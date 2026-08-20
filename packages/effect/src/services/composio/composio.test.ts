import type { Composio as ComposioClient } from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { ComposioAuthConfigs } from "#services/composio/authConfigs";
import { ComposioConnectedAccounts } from "#services/composio/connectedAccounts";
import { ComposioToolkits } from "#services/composio/toolkits";

type StubClient = ComposioClient<VercelProvider>;

const asClient = (value: unknown) => value as StubClient;

describe("ComposioConnectedAccounts", () => {
  it.effect(
    "maps a rejected list call to ComposioConnectedAccountsCause with the operation name",
    Effect.fn(function* () {
      const accounts = new ComposioConnectedAccounts(
        asClient({
          connectedAccounts: { list: () => Promise.reject(new Error("upstream exploded")) },
        }),
      );

      const error = yield* accounts.list({ userIds: ["member_1"] }).pipe(Effect.flip);

      expect(error._tag).toBe("ComposioError");
      expect(error.cause._tag).toBe("ComposioConnectedAccountsCause");
      expect(error.cause.operation).toBe("connectedAccounts.list");
      expect(error.cause.message).toBe("Failed to list connected accounts");
      expect(Option.isSome(error.cause.originalError)).toBe(true);
    }),
  );

  it.effect(
    "distinguishes delete failures from list failures",
    Effect.fn(function* () {
      const accounts = new ComposioConnectedAccounts(
        asClient({
          connectedAccounts: { delete: () => Promise.reject(new Error("nope")) },
        }),
      );

      const error = yield* accounts.delete("ca_1").pipe(Effect.flip);

      expect(error.cause.operation).toBe("connectedAccounts.delete");
    }),
  );

  it.effect(
    "threads the Effect abort signal into the SDK call",
    Effect.fn(function* () {
      const seen: Array<AbortSignal | undefined> = [];
      const accounts = new ComposioConnectedAccounts(
        asClient({
          connectedAccounts: {
            list: (_query: unknown, options: { signal?: AbortSignal }) => {
              seen.push(options.signal);

              return Promise.resolve({ items: [], nextCursor: null, totalPages: 1 });
            },
          },
        }),
      );

      yield* accounts.list();

      expect(seen).toHaveLength(1);
      expect(seen[0]).toBeInstanceOf(AbortSignal);
    }),
  );

  it.effect(
    "returns the SDK payload untouched on success",
    Effect.fn(function* () {
      const payload = { items: [{ id: "ca_1" }], nextCursor: null, totalPages: 1 };
      const accounts = new ComposioConnectedAccounts(
        asClient({ connectedAccounts: { list: () => Promise.resolve(payload) } }),
      );

      const result = yield* accounts.list();

      expect(result).toBe(payload);
    }),
  );
});

describe("ComposioToolkits", () => {
  it.effect(
    "sends listRaw through the raw client with snake_case query parameters",
    Effect.fn(function* () {
      const calls: Array<Record<string, unknown>> = [];
      const toolkits = new ComposioToolkits(
        asClient({
          getClient: () => ({
            toolkits: {
              list: (query: Record<string, unknown>) => {
                calls.push(query);

                return Promise.resolve({ items: [], next_cursor: null });
              },
            },
          }),
        }),
      );

      yield* toolkits.listRaw({ search: "slack", cursor: "c1", limit: 30, sortBy: "usage" });

      expect(calls[0]).toMatchObject({
        search: "slack",
        cursor: "c1",
        limit: 30,
        sort_by: "usage",
      });
    }),
  );

  it.effect(
    "maps a failing toolkit lookup to ComposioToolkitsCause",
    Effect.fn(function* () {
      const toolkits = new ComposioToolkits(
        asClient({ toolkits: { get: () => Promise.reject(new Error("404")) } }),
      );

      const error = yield* toolkits.getBySlug("gmail").pipe(Effect.flip);

      expect(error.cause._tag).toBe("ComposioToolkitsCause");
      expect(error.cause.operation).toBe("toolkits.getBySlug");
    }),
  );

  it.effect(
    "passes the authorize arguments positionally to the SDK",
    Effect.fn(function* () {
      const calls: unknown[][] = [];
      const toolkits = new ComposioToolkits(
        asClient({
          toolkits: {
            authorize: (...args: unknown[]) => {
              calls.push(args);

              return Promise.resolve({ id: "ca_1", redirectUrl: "https://example.test" });
            },
          },
        }),
      );

      yield* toolkits.authorize({ userId: "member_1", toolkitSlug: "gmail" });

      expect(calls[0]?.slice(0, 3)).toEqual(["member_1", "gmail", undefined]);
    }),
  );
});

describe("ComposioAuthConfigs", () => {
  it.effect(
    "puts the status before the nanoid, matching the SDK signature",
    Effect.fn(function* () {
      const calls: unknown[][] = [];
      const authConfigs = new ComposioAuthConfigs(
        asClient({
          authConfigs: {
            updateStatus: (...args: unknown[]) => {
              calls.push(args);

              return Promise.resolve({ id: "ac_1" });
            },
          },
        }),
      );

      yield* authConfigs.updateStatus("DISABLED", "ac_1");

      expect(calls[0]?.slice(0, 2)).toEqual(["DISABLED", "ac_1"]);
    }),
  );
});
