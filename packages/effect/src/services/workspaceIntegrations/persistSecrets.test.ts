import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option, Ref } from "effect";
import { isSealedSecret } from "#services/agentEnvironmentEncryption/envelope";
import { openIntegrationSecrets, sealIntegrationSecrets } from "#services/integrations/secrets";
import {
  readWorkspaceIntegration,
  updateWorkspaceSpecifics,
  upsertWorkspaceIntegration,
} from "#services/workspaceIntegrations/persist";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

const ORG_ID = "org_secrets";

const LINEAR = { tier: "workspace", ownerId: ORG_ID, provider: "Linear" } as const;

const GRANOLA = { tier: "workspace", ownerId: ORG_ID, provider: "Granola" } as const;

const LINEAR_SPECIFICS = {
  accessToken: "lin_access",
  refreshToken: "lin_refresh",
  expiresAt: null,
  scope: "read",
  tokenType: "Bearer",
  revokedAt: null,
};

interface NestedWrite {
  readonly upsert?: { readonly create: object; readonly update: object };
  readonly create?: object;
}

interface WriteArgs {
  readonly data?: { readonly linearProviderSpecifics?: NestedWrite };
  readonly update?: { readonly linearProviderSpecifics?: NestedWrite };
  readonly create?: { readonly linearProviderSpecifics?: NestedWrite };
}

const writesLayer = (writes: Ref.Ref<ReadonlyArray<WriteArgs>>, row: unknown = null) =>
  Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        findUnique: () => Effect.succeed(row),
        upsert: (args: WriteArgs) =>
          Ref.update(writes, (seen) => [...seen, args]).pipe(Effect.as({ id: "integration_1" })),
        update: (args: WriteArgs) =>
          Ref.update(writes, (seen) => [...seen, args]).pipe(Effect.as({ id: "integration_1" })),
      },
    } as never),
  );

const openLinear = (columns: object) =>
  openIntegrationSecrets(LINEAR, columns).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

describe("workspace integration secrets", () => {
  it.effect("seals the tokens a connection upserts in both nested writes", () =>
    Effect.gen(function* () {
      const writes = yield* Ref.make<ReadonlyArray<WriteArgs>>([]);

      yield* upsertWorkspaceIntegration({
        orgId: ORG_ID,
        provider: "Linear",
        installedByMemberId: "member_1",
        identity: { accountExternalId: "linear_org", accountLabel: "Acme" },
        specifics: LINEAR_SPECIFICS,
      }).pipe(Effect.provide(writesLayer(writes)));

      const [write] = yield* Ref.get(writes);
      const created = write?.create?.linearProviderSpecifics?.create ?? {};
      const updated = write?.update?.linearProviderSpecifics?.upsert?.update ?? {};

      expect(JSON.stringify(write)).not.toContain("lin_access");
      expect(JSON.stringify(write)).not.toContain("lin_refresh");
      expect(yield* openLinear(created)).toEqual(LINEAR_SPECIFICS);
      expect(yield* openLinear(updated)).toEqual(LINEAR_SPECIFICS);
    }),
  );

  it.effect("seals refreshed tokens under the workspace that owns them", () =>
    Effect.gen(function* () {
      const writes = yield* Ref.make<ReadonlyArray<WriteArgs>>([]);

      yield* updateWorkspaceSpecifics({
        integrationId: "integration_1",
        orgId: ORG_ID,
        provider: "Linear",
        specifics: { ...LINEAR_SPECIFICS, accessToken: "lin_fresh" },
      }).pipe(Effect.provide(writesLayer(writes)));

      const [write] = yield* Ref.get(writes);
      const stored = write?.data?.linearProviderSpecifics?.upsert?.update ?? {};
      const otherWorkspace = yield* openIntegrationSecrets(
        { ...LINEAR, ownerId: "org_other" },
        stored,
      ).pipe(Effect.provide(AppSecretsEncryptionTestLayer), Effect.exit);

      expect(yield* openLinear(stored)).toMatchObject({ accessToken: "lin_fresh" });
      expect(otherWorkspace._tag).toBe("Failure");
    }),
  );

  it.effect("opens sealed and legacy plaintext secrets on read", () =>
    Effect.gen(function* () {
      const writes = yield* Ref.make<ReadonlyArray<WriteArgs>>([]);
      const granola = yield* sealIntegrationSecrets(GRANOLA, {
        accessToken: "grn_key",
        webhookId: "hook_1",
        webhookSecret: "whsec_1",
        lastDeliveryAt: null,
        pollCursorAt: null,
        revokedAt: null,
      });
      const row = {
        id: "integration_1",
        organizationId: ORG_ID,
        provider: "Granola",
        githubProviderSpecifics: null,
        linearProviderSpecifics: LINEAR_SPECIFICS,
        granolaProviderSpecifics: granola,
      };

      const read = yield* readWorkspaceIntegration({ orgId: ORG_ID, provider: "Granola" }).pipe(
        Effect.provide(writesLayer(writes, row)),
      );
      const opened = Option.getOrThrow(read);

      expect(isSealedSecret(granola.webhookSecret ?? "")).toBe(true);
      expect(opened.granolaProviderSpecifics).toMatchObject({
        accessToken: "grn_key",
        webhookSecret: "whsec_1",
      });
      expect(opened.linearProviderSpecifics).toEqual(LINEAR_SPECIFICS);
      expect(opened.githubProviderSpecifics).toBeNull();
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );
});
