import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { isSealedSecret } from "#services/agentEnvironmentEncryption/envelope";
import { openIntegrationSecrets, sealIntegrationSecrets } from "#services/integrations/secrets";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

const WORKSPACE_GRANOLA = { tier: "workspace", ownerId: "org-1", provider: "Granola" } as const;

const MEMBER_LINEAR = { tier: "member", ownerId: "member-1", provider: "Linear" } as const;

describe("integration secrets", () => {
  it.effect("seals only the secret columns and opens them back", () =>
    Effect.gen(function* () {
      const pollCursorAt = new Date("2026-10-01T00:00:00.000Z");
      const sealed = yield* sealIntegrationSecrets(WORKSPACE_GRANOLA, {
        accessToken: "grn_key",
        webhookId: "hook-1",
        webhookSecret: "whsec_secret",
        pollCursorAt,
      });
      const opened = yield* openIntegrationSecrets(WORKSPACE_GRANOLA, sealed);

      expect(isSealedSecret(sealed.accessToken)).toBe(true);
      expect(isSealedSecret(sealed.webhookSecret ?? "")).toBe(true);
      expect(sealed.webhookId).toBe("hook-1");
      expect(sealed.pollCursorAt).toBe(pollCursorAt);
      expect(opened).toEqual({
        accessToken: "grn_key",
        webhookId: "hook-1",
        webhookSecret: "whsec_secret",
        pollCursorAt,
      });
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );

  it.effect("leaves null and absent secrets alone", () =>
    Effect.gen(function* () {
      const sealed = yield* sealIntegrationSecrets(WORKSPACE_GRANOLA, {
        accessToken: "grn_key",
        webhookSecret: null,
      });
      const webhookOnly: Partial<WorkspaceSpecificsWithoutDBKeys<"Granola">> = { webhookId: null };
      const patch = yield* sealIntegrationSecrets(WORKSPACE_GRANOLA, webhookOnly);

      expect(sealed.webhookSecret).toBeNull();
      expect(patch).toEqual({ webhookId: null });
      expect(Object.keys(sealed).sort()).toEqual(["accessToken", "webhookSecret"]);
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );

  it.effect("does not seal an envelope twice", () =>
    Effect.gen(function* () {
      const once = yield* sealIntegrationSecrets(MEMBER_LINEAR, {
        accessToken: "lin_access",
        refreshToken: "lin_refresh",
      });
      const twice = yield* sealIntegrationSecrets(MEMBER_LINEAR, once);

      expect(twice).toEqual(once);
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );

  it.effect("reads legacy plaintext columns unchanged", () =>
    Effect.gen(function* () {
      const opened = yield* openIntegrationSecrets(MEMBER_LINEAR, {
        accessToken: "lin_access",
        refreshToken: "lin_refresh",
        email: "a@example.com",
      });

      expect(opened).toEqual({
        accessToken: "lin_access",
        refreshToken: "lin_refresh",
        email: "a@example.com",
      });
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );

  it.effect("dies when an envelope belongs to another owner", () =>
    Effect.gen(function* () {
      const sealed = yield* sealIntegrationSecrets(MEMBER_LINEAR, { accessToken: "lin_access" });
      const exit = yield* openIntegrationSecrets(
        { ...MEMBER_LINEAR, ownerId: "member-2" },
        sealed,
      ).pipe(Effect.exit);

      expect(exit._tag).toBe("Failure");
      expect(exit._tag === "Failure" && exit.cause._tag).toBe("Die");
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );
});
