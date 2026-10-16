import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppPushReferencePayloadSchema,
  ReintersectAppRevalidateReferencePayloadSchema,
} from "@reintersect/api/apps";
import type {
  ConnectorResourceRecord,
  IntegrationReferenceIdentity,
} from "@reintersect/effect/schema";
import type {
  GrantedIntegrationReference,
  WrittenConnectorResource,
} from "@reintersect/effect/services";
import { ReintersectAppReferenceKindUnknownError } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  IntegrationGrantedReferenceDetails,
  integrationRef,
  integrationReferenceIdentifier,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema";
import {
  ConnectorResources,
  pushedReferenceDetails,
  requireReferenceKind,
} from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";
import { scheduleConnectorResourceSync } from "#connectorMemorySync";
import { requireAppScope } from "#public/apps/scopes";
import { reintersectApiErrorFields } from "#public/errors";
import { scheduleReferenceFollowUps } from "./persist";

const SUMMARY_MAX_LENGTH = 280;

const RECORD_SELECT = {
  provider: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  state: true,
  authorLogin: true,
  authorName: true,
  authorAvatarUrl: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
  details: true,
  syncedAt: true,
} as const;

const isGrantedReference = Schema.is(IntegrationGrantedReferenceDetails);

const unavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("App references are temporarily unavailable."),
  );

interface ReferenceRequest {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly kind: string;
  readonly externalId: string;
}

const identityOf = ({ principal, kind, externalId }: ReferenceRequest) => ({
  appId: principal.appId,
  kind,
  externalId,
});

const externalRefOf = (request: ReferenceRequest) =>
  integrationRef(integrationReferenceIdentifier(identityOf(request)));

const requireKind = ({ principal, kind }: ReferenceRequest) =>
  requireReferenceKind({
    organizationId: principal.workspaceId,
    installId: principal.installId,
    appId: principal.appId,
    kind,
  }).pipe(
    Effect.catchTags({
      IntegrationReferenceKindUnknownError: () =>
        new ReintersectAppReferenceKindUnknownError({
          ...reintersectApiErrorFields(`This app does not declare the reference kind "${kind}".`, [
            "kind",
          ]),
          kind,
        }),
      PrismaConnectionError: unavailable,
    }),
  );

const findReference = Effect.fn("appReferences.findReference")(function* (
  request: ReferenceRequest,
) {
  const db = yield* PrismaService;

  return yield* db.connectorResource
    .findUnique({
      where: {
        organizationId_externalRef: {
          organizationId: request.principal.workspaceId,
          externalRef: externalRefOf(request),
        },
      },
      select: RECORD_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable), Effect.catchTag("PrismaConnectionError", unavailable));
});

const lockReference = Effect.fn("appReferences.lockReference")(function* (
  request: ReferenceRequest,
) {
  const db = yield* PrismaService;

  yield* db
    .$queryRaw(
      Prisma.sql`SELECT "id" FROM "ConnectorResource" WHERE "organizationId" = ${request.principal.workspaceId} AND "externalRef" = ${externalRefOf(request)} FOR UPDATE`,
    )
    .pipe(Effect.mapError(unavailable));
});

const grantedBaseOf = (
  record: ConnectorResourceRecord,
  identity: IntegrationReferenceIdentity,
): GrantedIntegrationReference =>
  Option.getOrElse(Option.filter(referenceDetailsOfRecord(record), isGrantedReference), () => ({
    provider: "integration" as const,
    ...identity,
    identifier: integrationReferenceIdentifier(identity),
    url: record.url,
    title: record.title,
    description: record.description,
    access: "granted" as const,
    summary: record.description.slice(0, SUMMARY_MAX_LENGTH),
  }));

export interface PushIntegrationReferenceOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppPushReferencePayloadSchema.Type;
}

export const pushIntegrationReference = Effect.fn("appReferences.push")(function* ({
  principal,
  payload: { externalId, fields, kind, version },
}: PushIntegrationReferenceOptions) {
  const db = yield* PrismaService;
  const resources = yield* ConnectorResources;

  const request = { principal, kind, externalId };

  yield* requireAppScope(principal, "references:write");

  const install = yield* requireKind(request);
  const now = new Date(yield* Clock.currentTimeMillis);
  const outcome = yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockReference(request);

      const stored = yield* findReference(request);

      if (Option.isNone(stored))
        return { applied: false, version, written: Option.none<WrittenConnectorResource>() };

      const current = grantedBaseOf(stored.value, identityOf(request));
      const newer = Option.filter(
        Option.fromNullable(current.revision),
        (revision) => revision > version,
      );

      if (Option.isSome(newer)) {
        return {
          applied: false,
          version: newer.value,
          written: Option.none<WrittenConnectorResource>(),
        };
      }

      const details = yield* pushedReferenceDetails({ install, current, fields, version });
      const written = yield* resources
        .writeConnectorResourceSnapshot({
          organizationId: principal.workspaceId,
          details,
          now,
          target: {
            provider: "integration",
            appId: details.appId,
            kind: details.kind,
            externalId: details.externalId,
            identifier: details.identifier,
            url: details.url,
          },
        })
        .pipe(Effect.mapError(unavailable));

      return { applied: true, version, written: Option.some(written) };
    }),
  );

  yield* Effect.transposeMapOption(outcome.written, (written) =>
    scheduleReferenceFollowUps({ organizationId: principal.workspaceId, written }),
  );

  return { applied: outcome.applied, version: outcome.version };
});

export interface RevalidateIntegrationReferenceOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppRevalidateReferencePayloadSchema.Type;
}

export const revalidateIntegrationReference = Effect.fn("appReferences.revalidate")(function* ({
  principal,
  payload: { externalId, kind },
}: RevalidateIntegrationReferenceOptions) {
  const request = { principal, kind, externalId };

  yield* requireAppScope(principal, "references:write");
  yield* requireKind(request);

  const stored = yield* findReference(request);

  yield* scheduleConnectorResourceSync({
    externalRef: externalRefOf(request),
    organizationId: principal.workspaceId,
    reason: "webhook",
  }).pipe(
    Effect.mapError(unavailable),
    Effect.when(() => Option.isSome(stored)),
  );
});
