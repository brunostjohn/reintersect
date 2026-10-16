import { describe, expect, it } from "@effect/vitest";
import {
  REINTERSECT_APP_CHECK_TREES_MAX,
  REINTERSECT_APP_JSON_SCHEMA_BUDGET,
} from "@reintersect/api/apps";
import { Array, Effect } from "effect";
import { vi } from "vitest";
import { seedRegistryApp } from "#apps/registry/testFixtures";
import { CHECK_TREES_PER_PRINCIPAL } from "./checkTrees";
import {
  issueDeployToken,
  MEMBER_KEY,
  makeToolingHttpClient,
  OWNER_KEY,
  postJson,
  ToolingTestLayer,
} from "./testFixtures";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const CHECK_PATH = "/v0/apps/check/trees";

const tree = (...content: ReadonlyArray<unknown>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy status" },
  content,
});

const line = (text: string) => ({ type: "uiText", content: [{ type: "text", text }] });

describe("POST /v0/apps/check/trees", () => {
  it.scoped("returns no issues for a valid tree and the validator's issues for invalid ones", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const response = yield* send(
        CHECK_PATH,
        postJson(
          {
            trees: [
              { key: "valid", tree: tree(line("Shipped")) },
              { key: "unknown", tree: tree({ type: "uiMarquee" }) },
              { key: "slot", tree: tree({ type: "uiAudienceSlot", attrs: { slot: "s1" } }) },
              { key: "wire", tree: { type: "uiBlock", attrs: { catalog: 1 }, content: [] } },
            ],
          },
          MEMBER_KEY,
        ),
      );

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        results: [
          { key: "valid", issues: [] },
          { key: "unknown", issues: [{ code: "unknownNode", path: ["content", 0] }] },
          { key: "slot", issues: [{ code: "invalidContent", path: ["content", 0] }] },
          { key: "wire", issues: [{ code: "malformed", path: ["attrs", "summary"] }] },
        ],
      });
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("accepts a deploy token", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const app = yield* seedRegistryApp();
      const token = yield* issueDeployToken(app.id);
      const response = yield* send(
        CHECK_PATH,
        postJson({ trees: [{ key: "0", tree: tree(line("Shipped")) }] }, token),
      );

      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({ results: [{ key: "0", issues: [] }] });
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("refuses batches over the count, size or key budgets", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const tooMany = yield* send(
        CHECK_PATH,
        postJson(
          {
            trees: Array.makeBy(REINTERSECT_APP_CHECK_TREES_MAX + 1, (index) => ({
              key: String(index),
              tree: tree(line("Shipped")),
            })),
          },
          MEMBER_KEY,
        ),
      );
      const oversized = yield* send(
        CHECK_PATH,
        postJson(
          {
            trees: [
              {
                key: "big",
                tree: tree(line("x".repeat(REINTERSECT_APP_JSON_SCHEMA_BUDGET.bytes))),
              },
            ],
          },
          MEMBER_KEY,
        ),
      );
      const deep = yield* send(
        CHECK_PATH,
        postJson(
          {
            trees: [
              {
                key: "deep",
                tree: Array.reduce(Array.range(1, 100), {}, (inner: object) => ({ inner })),
              },
            ],
          },
          MEMBER_KEY,
        ),
      );
      const duplicated = yield* send(
        CHECK_PATH,
        postJson(
          {
            trees: [
              { key: "same", tree: tree(line("One")) },
              { key: "same", tree: tree(line("Two")) },
            ],
          },
          MEMBER_KEY,
        ),
      );

      expect([tooMany, oversized, deep, duplicated].map(({ status }) => status)).toStrictEqual([
        400, 400, 400, 400,
      ]);
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("refuses anonymous and unknown callers", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const body = { trees: [{ key: "0", tree: tree(line("Shipped")) }] };
      const anonymous = yield* send(CHECK_PATH, postJson(body));
      const unknown = yield* send(CHECK_PATH, postJson(body, "rei_unknown_key"));
      const foreignDeploy = yield* send(CHECK_PATH, postJson(body, "reidep_unknown"));

      expect([anonymous, unknown, foreignDeploy].map(({ status }) => status)).toStrictEqual([
        401, 401, 401,
      ]);
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("rate limits each caller separately", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const body = { trees: [{ key: "0", tree: tree(line("Shipped")) }] };
      const statuses = yield* Effect.forEach(Array.range(1, CHECK_TREES_PER_PRINCIPAL + 1), () =>
        Effect.map(send(CHECK_PATH, postJson(body, MEMBER_KEY)), ({ status }) => status),
      );
      const limited = yield* send(CHECK_PATH, postJson(body, MEMBER_KEY));
      const other = yield* send(CHECK_PATH, postJson(body, OWNER_KEY));

      expect(statuses.slice(0, CHECK_TREES_PER_PRINCIPAL).every((status) => status === 200)).toBe(
        true,
      );
      expect(statuses.at(-1)).toBe(429);
      expect(limited.body).toMatchObject({ _tag: "ReintersectApiRateLimitExceededError" });
      expect(other.status).toBe(200);
    }).pipe(Effect.provide(ToolingTestLayer)),
  );
});
