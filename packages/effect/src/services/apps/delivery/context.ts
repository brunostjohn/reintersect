import type { AppDeliveryContext } from "./types";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { openAppSigningSecrets } from "#services/apps/registry/secrets";
import { userDisplayName } from "#utils/userDisplayName";
import { AppDeliveryInstallUnavailableError, AppSigningKeyUnavailableError } from "./errors";
import { openInstallConfigSecrets } from "./installConfigSecrets";

const CONTEXT_SELECT = {
  id: true,
  organizationId: true,
  kind: true,
  status: true,
  scopes: true,
  deliveryDisabledAt: true,
  app: {
    select: {
      id: true,
      slug: true,
      hosting: true,
      endpointUrl: true,
      archivedAt: true,
      ownerMemberId: true,
    },
  },
  version: {
    select: { id: true, number: true, status: true, bundleSha: true, compatDate: true },
  },
} as const;

export const loadAppDeliveryContext = Effect.fn("appDelivery.loadContext")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  const { app, version, ...install } = yield* db.appInstall
    .findUnique({ where: { id: installId }, select: CONTEXT_SELECT })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AppDeliveryInstallUnavailableError({ installId, reason: "NotFound" })),
      ),
    );

  return { app, install, version } satisfies AppDeliveryContext;
});

export const loadAppInstallConfig = Effect.fn("appDelivery.loadInstallConfig")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.appInstallConfig.findUnique({
    where: { installId },
    select: { settings: true },
  });

  const stored = Option.flatMap(Option.fromNullable(row), ({ settings }) =>
    Schema.decodeUnknownOption(ReintersectAppJsonObjectSchema)(settings),
  );

  return yield* Option.match(stored, {
    onNone: () => Effect.succeedNone,
    onSome: (config) => openInstallConfigSecrets({ installId, config }).pipe(Effect.asSome),
  });
});

export const loadAppWebhookSecrets = Effect.fn("appDelivery.loadWebhookSecrets")(function* (
  appId: string,
) {
  const db = yield* PrismaService;

  const envelopes = yield* db.appSecret
    .findUnique({
      where: { appId },
      select: {
        signingKeyEnvelope: true,
        previousSigningKeyEnvelope: true,
        previousSigningKeyExpiresAt: true,
      },
    })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AppSigningKeyUnavailableError({ appId, reason: "Missing" })),
      ),
    );

  return yield* openAppSigningSecrets({ appId, ...envelopes }).pipe(
    Effect.mapError(() => new AppSigningKeyUnavailableError({ appId, reason: "Unreadable" })),
  );
});

export const loadAppDeliveryActor = Effect.fn("appDelivery.loadActor")(function* (
  memberId: string,
) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      timeZone: true,
      user: { select: { name: true, firstName: true, lastName: true } },
    },
  });

  return Option.map(Option.fromNullable(member), ({ id, timeZone, user }) => ({
    memberId: id,
    name: userDisplayName(user),
    timeZone,
  }));
});
