import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { openIntegrationSecrets } from "#services/integrations/secrets";
import {
  stampGranolaDelivery,
  writeGranolaState,
} from "#services/workspaceIntegrations/adapters/granola/state";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

interface UpdateCall {
  readonly where: { readonly id: string };
  readonly data: {
    readonly metadata: WorkspaceIntegrationMetadataPayload;
    readonly granolaProviderSpecifics?: {
      readonly update: {
        readonly webhookId?: string;
        readonly webhookSecret?: string;
        readonly lastDeliveryAt?: Date;
      };
    };
  };
}

const ORGANIZATION_ID = "org_1";

const prismaStub = (metadata: WorkspaceIntegrationMetadataPayload | null, calls: UpdateCall[]) =>
  Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        findUnique: () =>
          Effect.succeed(metadata === null ? null : { metadata, organizationId: ORGANIZATION_ID }),
        update: (call: UpdateCall) => {
          calls.push(call);

          return Effect.succeed({ id: call.where.id });
        },
      },
    } as never),
  );

describe("writeGranolaState", () => {
  it.effect("seeds the state for an integration that has never registered a webhook", () =>
    Effect.gen(function* () {
      const calls: UpdateCall[] = [];

      yield* writeGranolaState({
        integrationId: "integration_1",
        patch: { webhookRegistered: false, webhookReason: "plan" },
      }).pipe(Effect.provide(prismaStub(null, calls)));

      expect(calls).toHaveLength(1);
      expect(calls[0]?.where).toStrictEqual({ id: "integration_1" });
      expect(calls[0]?.data.metadata).toStrictEqual({
        granola: { webhookRegistered: false, webhookReason: "plan", lastDeliveryAt: null },
      });
      expect(calls[0]?.data.granolaProviderSpecifics).toBeUndefined();
    }),
  );

  it.effect("merges the patch into the stored state and leaves other providers alone", () =>
    Effect.gen(function* () {
      const calls: UpdateCall[] = [];
      const stored: WorkspaceIntegrationMetadataPayload = {
        github: { repositorySelection: "all", targetType: "Organization" },
        granola: {
          webhookRegistered: false,
          webhookReason: "scope",
          lastDeliveryAt: "2026-09-17T10:00:00.000Z",
        },
      };

      yield* writeGranolaState({
        integrationId: "integration_1",
        patch: { webhookRegistered: true, webhookReason: null },
        specifics: { webhookId: "whe_1", webhookSecret: "whsec_1" },
      }).pipe(Effect.provide(prismaStub(stored, calls)));

      expect(calls[0]?.data.metadata).toStrictEqual({
        github: { repositorySelection: "all", targetType: "Organization" },
        granola: {
          webhookRegistered: true,
          webhookReason: null,
          lastDeliveryAt: "2026-09-17T10:00:00.000Z",
        },
      });
      const written = calls[0]?.data.granolaProviderSpecifics?.update ?? {};
      const opened = yield* openIntegrationSecrets(
        { tier: "workspace", ownerId: ORGANIZATION_ID, provider: "Granola" },
        written,
      ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

      expect(written.webhookId).toBe("whe_1");
      expect(written.webhookSecret).not.toBe("whsec_1");
      expect(opened).toStrictEqual({ webhookId: "whe_1", webhookSecret: "whsec_1" });
    }),
  );
});

describe("stampGranolaDelivery", () => {
  it.effect("writes the delivery on the specifics and on the metadata state", () =>
    Effect.gen(function* () {
      const calls: UpdateCall[] = [];
      const at = new Date("2026-09-17T12:30:00.000Z");
      const stored: WorkspaceIntegrationMetadataPayload = {
        granola: { webhookRegistered: true, webhookReason: null, lastDeliveryAt: null },
      };

      yield* stampGranolaDelivery({ integrationId: "integration_1", at }).pipe(
        Effect.provide(prismaStub(stored, calls)),
      );

      expect(calls[0]?.data.metadata).toStrictEqual({
        granola: {
          webhookRegistered: true,
          webhookReason: null,
          lastDeliveryAt: "2026-09-17T12:30:00.000Z",
        },
      });
      expect(calls[0]?.data.granolaProviderSpecifics).toStrictEqual({
        update: { lastDeliveryAt: at },
      });
    }),
  );
});
