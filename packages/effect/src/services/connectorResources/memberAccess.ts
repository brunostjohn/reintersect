import type {
  IntegrationReferenceAccess,
  IntegrationReferenceTarget,
} from "#schema/externalReferences/integration";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Match, Option } from "effect";
import { externalRefOfTarget } from "#schema/connectorReferences";
import { referenceDetailsOfRecord } from "#schema/connectorResourceProjection";
import { withheldReferenceDetails } from "#services/apps/references/resolution";

export const INTEGRATION_REFERENCE_ACCESS_TTL = Duration.minutes(30);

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

export interface CachedIntegrationReferenceOptions {
  readonly organizationId: string;
  readonly memberId: string;
  readonly target: IntegrationReferenceTarget;
  readonly now: Date;
}

export const cachedIntegrationReference = Effect.fn(
  "connectorResources.cachedIntegrationReference",
)(function* ({ organizationId, memberId, target, now }: CachedIntegrationReferenceOptions) {
  const db = yield* PrismaService;

  const record = yield* db.connectorResource.findUnique({
    where: {
      organizationId_externalRef: { organizationId, externalRef: externalRefOfTarget(target) },
    },
    select: {
      ...RECORD_SELECT,
      memberAccess: { where: { memberId }, select: { granted: true, checkedAt: true } },
    },
  });
  const freshAfter = now.getTime() - Duration.toMillis(INTEGRATION_REFERENCE_ACCESS_TTL);

  return Option.flatMap(Option.fromNullable(record), ({ memberAccess, ...stored }) =>
    Option.flatMap(
      Array.findFirst(memberAccess, ({ checkedAt }) => checkedAt.getTime() > freshAfter),
      ({ granted }) =>
        granted
          ? Option.map(referenceDetailsOfRecord(stored), (details) => ({
              details,
              syncedAt: stored.syncedAt,
            }))
          : Option.some({
              details: withheldReferenceDetails({ target, access: "forbidden" }),
              syncedAt: null,
            }),
    ),
  );
});

export interface RecordIntegrationMemberAccessOptions {
  readonly organizationId: string;
  readonly externalRef: string;
  readonly memberId: string;
  readonly access: IntegrationReferenceAccess;
  readonly now: Date;
}

export const recordIntegrationMemberAccess = Effect.fn(
  "connectorResources.recordIntegrationMemberAccess",
)(function* ({
  organizationId,
  externalRef,
  memberId,
  access,
  now,
}: RecordIntegrationMemberAccessOptions) {
  const db = yield* PrismaService;

  const resource = yield* db.connectorResource.findUnique({
    where: { organizationId_externalRef: { organizationId, externalRef } },
    select: { id: true },
  });

  yield* Effect.transposeMapOption(Option.fromNullable(resource), ({ id }) =>
    Match.value(access).pipe(
      Match.when("unauthorized", () =>
        db.connectorResourceMemberAccess.deleteMany({
          where: { connectorResourceId: id, memberId },
        }),
      ),
      Match.orElse(() => {
        const outcome = { granted: access === "granted", checkedAt: now };

        return db.connectorResourceMemberAccess.upsert({
          where: { connectorResourceId_memberId: { connectorResourceId: id, memberId } },
          create: { connectorResourceId: id, memberId, ...outcome },
          update: outcome,
        });
      }),
    ),
  );
});
