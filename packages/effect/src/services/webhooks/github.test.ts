import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { sign } from "@octokit/webhooks-methods";
import { ConfigProvider, Effect, Exit } from "effect";
import { GithubWebhooks } from "#services/webhooks/github";

const SECRET = "shhh-github";

const BODY = JSON.stringify({ action: "opened", number: 7 });

const request = (body: string, headers: Record<string, string>) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/integrations/github/webhook", {
      method: "POST",
      headers,
      body,
    }),
  );

const parseWith = (body: string, headers: Record<string, string>) =>
  Effect.gen(function* () {
    const github = yield* GithubWebhooks;

    return yield* github.parse;
  }).pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request(body, headers)),
    Effect.provide(GithubWebhooks.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["GITHUB_WEBHOOK_SIGNING_SECRET", SECRET]])),
    ),
  );

describe("GithubWebhooks", () => {
  it.effect("accepts a delivery signed with the configured secret", () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => sign(SECRET, BODY));

      const result = yield* parseWith(BODY, {
        "x-hub-signature-256": signature,
        "x-github-event": "pull_request",
        "x-github-delivery": "delivery-1",
      });

      expect(result.event).toBe("pull_request");
      expect(result.deliveryId).toBe("delivery-1");
      expect(result.payload).toStrictEqual({ action: "opened", number: 7 });
    }),
  );

  it.effect("rejects a body that was changed after signing", () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => sign(SECRET, BODY));

      const exit = yield* Effect.exit(
        parseWith(JSON.stringify({ action: "closed", number: 7 }), {
          "x-hub-signature-256": signature,
          "x-github-event": "pull_request",
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("WebhookSignatureError");
    }),
  );

  it.effect("rejects a delivery signed with a different secret", () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => sign("not-the-secret", BODY));

      const exit = yield* Effect.exit(
        parseWith(BODY, { "x-hub-signature-256": signature, "x-github-event": "push" }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("WebhookSignatureError");
    }),
  );

  it.effect("rejects a delivery with no signature header at all", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(parseWith(BODY, { "x-github-event": "push" }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("MissingSignatureHeader");
    }),
  );

  it.effect("rejects a correctly signed body that is not JSON", () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => sign(SECRET, "not json"));

      const exit = yield* Effect.exit(
        parseWith("not json", { "x-hub-signature-256": signature, "x-github-event": "push" }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("InvalidJson");
    }),
  );
});
