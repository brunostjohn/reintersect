import type {
  WorkspaceGranolaIntegrationState,
  WorkspaceIntegrationMetadataPayload,
} from "@reintersect/database";
import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { dbFailure } from "#services/integrations/failures";
import { workspaceSpecificsPatch } from "#services/workspaceIntegrations/specificsWrite";

const EMPTY_METADATA: WorkspaceIntegrationMetadataPayload = {};

const UNREGISTERED_GRANOLA_STATE: WorkspaceGranolaIntegrationState = {
  webhookRegistered: false,
  webhookReason: null,
  lastDeliveryAt: null,
};

export interface WriteGranolaStateOptions {
  readonly integrationId: string;
  readonly patch: Partial<WorkspaceGranolaIntegrationState>;
  readonly specifics?: Partial<WorkspaceSpecificsWithoutDBKeys<"Granola">>;
}

export const writeGranolaState = Effect.fn("workspaceIntegrations.granolaState.write")(function* ({
  integrationId,
  patch,
  specifics,
}: WriteGranolaStateOptions) {
  const db = yield* PrismaService;

  const row = yield* db.workspaceIntegration
    .findUnique({ where: { id: integrationId }, select: { metadata: true } })
    .pipe(Effect.mapError(dbFailure));

  const metadata = row?.metadata ?? EMPTY_METADATA;

  yield* db.workspaceIntegration
    .update({
      where: { id: integrationId },
      data: {
        metadata: {
          ...metadata,
          granola: { ...UNREGISTERED_GRANOLA_STATE, ...metadata.granola, ...patch },
        },
        ...(specifics === undefined ? {} : workspaceSpecificsPatch("Granola", specifics)),
      },
    })
    .pipe(Effect.mapError(dbFailure));
});

export interface StampGranolaDeliveryOptions {
  readonly integrationId: string;
  readonly at: Date;
}

export const stampGranolaDelivery = ({ integrationId, at }: StampGranolaDeliveryOptions) =>
  writeGranolaState({
    integrationId,
    patch: { lastDeliveryAt: at.toISOString() },
    specifics: { lastDeliveryAt: at },
  });
