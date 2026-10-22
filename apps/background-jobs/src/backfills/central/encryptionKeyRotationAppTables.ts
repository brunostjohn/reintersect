import type { Prisma } from "@reintersect/database/generatedClient";
import type {
  BackfillWorkspaceFilter,
  SealedRowResult,
  SealedRowsPage,
  SealedTable,
} from "./types";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  resealAppEnvVar,
  resealAppSigningKey,
  resealDeliveryDataSecrets,
  resealInstallConfigSecrets,
} from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";
import {
  APP_ENCRYPTION_KEY,
  afterRow,
  appSealedRow,
  changedColumns,
  inWorkspaces,
  resealOptional,
  rotateSealedRows,
  SEALED_ROWS_PER_STEP,
} from "./encryptionKeyRotationRows";

const appWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({ app: { organizationId } }));

const installWhere = (workspaces: BackfillWorkspaceFilter) =>
  inWorkspaces(workspaces, (organizationId) => ({ install: { organizationId } }));

const lifecycleDeliveryWhere = (workspaces: BackfillWorkspaceFilter) =>
  ({
    class: "Lifecycle",
    installId: { not: null },
    ...installWhere(workspaces),
  }) satisfies Prisma.AppDeliveryWhereInput;

interface PreviousSigningKeyOptions {
  readonly appId: string;
  readonly envelope: string | null;
  readonly expiresAt: Date | null;
  readonly nowMs: number;
}

const resealPreviousSigningKey = ({
  appId,
  envelope,
  expiresAt,
  nowMs,
}: PreviousSigningKeyOptions) => {
  const reseal = resealOptional(envelope, (sealed) =>
    resealAppSigningKey({ appId, envelope: sealed }),
  );

  return Effect.if((expiresAt?.getTime() ?? 0) > nowMs, {
    onTrue: () => reseal,
    onFalse: () =>
      reseal.pipe(
        Effect.catchTags({
          SecretEnvelopeDecryptionError: () => Effect.succeedNone,
          SecretEnvelopeAuthenticationError: () => Effect.succeedNone,
        }),
      ),
  });
};

export const AppSigningKeys = {
  table: "AppSecret",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.appSigningKeys.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.appSecret.count({ where: appWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.appSigningKeys.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const nowMs = yield* Clock.currentTimeMillis;
    const rows = yield* db.appSecret.findMany({
      where: { ...appWhere(page.workspaces), appId: afterRow(page.after) },
      select: {
        appId: true,
        signingKeyEnvelope: true,
        previousSigningKeyEnvelope: true,
        previousSigningKeyExpiresAt: true,
      },
      orderBy: { appId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "AppSecret",
      rows,
      id: ({ appId }) => appId,
      rotate: (row) =>
        appSealedRow({
          reseal: Effect.all({
            signingKeyEnvelope: resealAppSigningKey({
              appId: row.appId,
              envelope: row.signingKeyEnvelope,
            }),
            previousSigningKeyEnvelope: resealPreviousSigningKey({
              appId: row.appId,
              envelope: row.previousSigningKeyEnvelope,
              expiresAt: row.previousSigningKeyExpiresAt,
              nowMs,
            }),
          }).pipe(Effect.map((patch) => changedColumns(patch))),
          write: (patch) =>
            db.appSecret.updateMany({
              where: {
                appId: row.appId,
                signingKeyEnvelope: row.signingKeyEnvelope,
                previousSigningKeyEnvelope: row.previousSigningKeyEnvelope,
              },
              data: {
                signingKeyEnvelope: Option.getOrUndefined(patch.signingKeyEnvelope),
                previousSigningKeyEnvelope: Option.getOrUndefined(patch.previousSigningKeyEnvelope),
              },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const AppEnvVars = {
  table: "AppEnvVar",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.appEnvVars.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.appEnvVar.count({ where: appWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.appEnvVars.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.appEnvVar.findMany({
      where: { ...appWhere(page.workspaces), id: afterRow(page.after) },
      select: { id: true, appId: true, environment: true, key: true, valueEnvelope: true },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "AppEnvVar",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        appSealedRow({
          reseal: resealAppEnvVar({
            appId: row.appId,
            environment: row.environment,
            key: row.key,
            envelope: row.valueEnvelope,
          }),
          write: (valueEnvelope) =>
            db.appEnvVar.updateMany({
              where: { id: row.id, valueEnvelope: row.valueEnvelope },
              data: { valueEnvelope },
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const AppInstallConfigs = {
  table: "AppInstallConfig",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.appInstallConfigs.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.appInstallConfig.count({ where: installWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.appInstallConfigs.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.appInstallConfig.findMany({
      where: { ...installWhere(page.workspaces), installId: afterRow(page.after) },
      select: { installId: true, settings: true, updatedAt: true },
      orderBy: { installId: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "AppInstallConfig",
      rows,
      id: ({ installId }) => installId,
      rotate: (row) =>
        Option.match(Schema.decodeUnknownOption(ReintersectAppJsonObjectSchema)(row.settings), {
          onNone: () => Effect.succeed<SealedRowResult>("current"),
          onSome: (config) =>
            appSealedRow({
              reseal: resealInstallConfigSecrets({ installId: row.installId, config }),
              write: (settings) =>
                db.appInstallConfig.updateMany({
                  where: { installId: row.installId, updatedAt: row.updatedAt },
                  data: { settings },
                }),
            }),
        }),
    });
  }),
} satisfies SealedTable;

export const AppLifecycleDeliveries = {
  table: "AppDelivery",
  key: APP_ENCRYPTION_KEY,
  global: false,
  count: Effect.fn("backfills.encryptionKeyRotation.appLifecycleDeliveries.count")(function* (
    workspaces: BackfillWorkspaceFilter,
  ) {
    const db = yield* PrismaService;

    return yield* db.appDelivery.count({ where: lifecycleDeliveryWhere(workspaces) });
  }),
  step: Effect.fn("backfills.encryptionKeyRotation.appLifecycleDeliveries.step")(function* (
    page: SealedRowsPage,
  ) {
    const db = yield* PrismaService;

    const rows = yield* db.appDelivery.findMany({
      where: { ...lifecycleDeliveryWhere(page.workspaces), id: afterRow(page.after) },
      select: { id: true, installId: true, payload: true, updatedAt: true },
      orderBy: { id: "asc" },
      take: SEALED_ROWS_PER_STEP,
    });

    return yield* rotateSealedRows({
      table: "AppDelivery",
      rows,
      id: ({ id }) => id,
      rotate: (row) =>
        Option.match(Option.fromNullable(row.installId), {
          onNone: () => Effect.succeed<SealedRowResult>("current"),
          onSome: (installId) =>
            appSealedRow({
              reseal: resealDeliveryDataSecrets({ installId, data: row.payload }),
              write: (payload) =>
                db.appDelivery.updateMany({
                  where: { id: row.id, updatedAt: row.updatedAt },
                  data: { payload },
                }),
            }),
        }),
    });
  }),
} satisfies SealedTable;
