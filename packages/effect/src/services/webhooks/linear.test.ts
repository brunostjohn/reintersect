import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Logger } from "effect";
import { LinearWebhooks } from "#services/webhooks/linear";

const SECRET = "shhh-linear";

const captureLogs = (logs: unknown[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ message }) => {
      logs.push(message);
    }),
  );

const oauthAppRevoked = {
  action: "revoked",
  createdAt: "2026-08-14T12:00:00.000Z",
  oauthClientId: "oauth-client-1",
  organizationId: "org-1",
  type: "OAuthApp",
  webhookId: "webhook-1",
  webhookTimestamp: Date.now(),
};

const signatureFor = (body: string) => createHmac("sha256", SECRET).update(body).digest("hex");

const request = (body: string, headers: Record<string, string>) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/integrations/linear/webhook", {
      method: "POST",
      headers,
      body,
    }),
  );

const parseWith = (body: string, headers: Record<string, string>) =>
  Effect.gen(function* () {
    const linear = yield* LinearWebhooks;

    return yield* linear.parse;
  }).pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request(body, headers)),
    Effect.provide(LinearWebhooks.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["LINEAR_WEBHOOK_SIGNING_SECRET", SECRET]])),
    ),
  );

const signedParse = (payload: unknown) => {
  const body = JSON.stringify(payload);

  return parseWith(body, { "linear-signature": signatureFor(body) });
};

describe("LinearWebhooks", () => {
  it.effect("accepts and decodes a delivery signed with the configured secret", () =>
    Effect.gen(function* () {
      const payload = yield* signedParse(oauthAppRevoked);

      expect(payload.type).toBe("OAuthApp");
      expect(payload.action).toBe("revoked");
      expect(payload).toMatchObject({ createdAt: expect.any(Date) });
    }),
  );

  it.effect("rejects a body that was changed after signing", () =>
    Effect.gen(function* () {
      const signature = signatureFor(JSON.stringify(oauthAppRevoked));
      const tampered = JSON.stringify({ ...oauthAppRevoked, organizationId: "org-2" });

      const exit = yield* Effect.exit(parseWith(tampered, { "linear-signature": signature }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("WebhookSignatureError");
    }),
  );

  it.effect("rejects a delivery with no signature header at all", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(parseWith(JSON.stringify(oauthAppRevoked), {}));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("MissingSignatureHeader");
    }),
  );

  it.effect("rejects a correctly signed payload whose shape it does not model", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(signedParse({ type: "OAuthApp", action: "revoked" }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("PayloadDidNotMatchSchema");
    }),
  );

  it.effect("names the delivery type and action it could not decode", () =>
    Effect.gen(function* () {
      const logs: unknown[] = [];

      const exit = yield* Effect.exit(
        signedParse({ type: "Issue", action: "update", data: { id: "issue-1" } }).pipe(
          Effect.provide(captureLogs(logs)),
        ),
      );

      const logged = JSON.stringify(logs);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("PayloadDidNotMatchSchema");
      expect(logged).toContain("Linear sent a delivery this build cannot decode");
      expect(logged).toContain("Issue");
      expect(logged).toContain("update");
      expect(logged).toContain("parseIssues");
      expect(logged).toMatch(
        /"(Missing|Type|Unexpected|Composite|Refinement|Transformation|Forbidden):/,
      );
    }),
  );

  it.effect("ignores fields Linear adds that we do not model", () =>
    Effect.gen(function* () {
      const payload = yield* signedParse({ ...oauthAppRevoked, somethingLinearAddedLater: true });

      expect(payload.type).toBe("OAuthApp");
    }),
  );
});
