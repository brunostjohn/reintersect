import type {
  EnqueueIntegrationReferenceEventsOptions,
  IntegrationReferenceOccurrence,
} from "./types";
import { ReintersectAppReferenceOccurrenceDataSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { ConnectorResourceIntegrationDetailsSchema } from "#schema/connectorResources";
import { parseIntegrationRef } from "#schema/externalReferences/integration";
import { enqueueAppLifecycleDelivery } from "#services/apps/delivery/lifecycle";
import { appReachesCircle, loadAppCircleReach } from "#services/apps/reach/index";
import { LIVE_APP_INSTALL_STATUSES } from "#services/apps/registry/installStatus";
import { manifestSubscribesTo } from "#services/apps/registry/manifestEvents";

const UNKNOWN_REVISION = 0;

const REFERENCE_EVENT_SCOPE = "conversations:read";

type ReferenceEventType = "reference.created" | "reference.removed";

interface TypedOccurrence extends IntegrationReferenceOccurrence {
  readonly type: ReferenceEventType;
}

const typed =
  (type: ReferenceEventType) => (occurrences: ReadonlyArray<IntegrationReferenceOccurrence>) =>
    Array.map(occurrences, (occurrence): TypedOccurrence => ({ ...occurrence, type }));

const CIRCLE_SELECT = { id: true, visibility: true, external: true } as const;

const referenceCircle = Effect.fn("appReferences.referenceCircle")(function* (
  options: EnqueueIntegrationReferenceEventsOptions,
) {
  const db = yield* PrismaService;

  if (options.conversationId === null) {
    return yield* db.team.findFirst({
      where: { id: options.circleId, orgId: options.organizationId },
      select: CIRCLE_SELECT,
    });
  }

  const conversation = yield* db.teamMessageBoardPost.findFirst({
    where: { id: options.conversationId, team: { orgId: options.organizationId } },
    select: { team: { select: CIRCLE_SELECT } },
  });

  return conversation?.team ?? null;
});

const revisionOf = (details: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ConnectorResourceIntegrationDetailsSchema)(details),
    Option.flatMap(({ revision }) => Option.fromNullable(revision)),
    Option.getOrElse(() => UNKNOWN_REVISION),
  );

export const enqueueIntegrationReferenceEvents = Effect.fn("appReferences.enqueueEvents")(
  function* (options: EnqueueIntegrationReferenceEventsOptions) {
    const db = yield* PrismaService;

    const { organizationId, conversationId, created, removed } = options;

    const occurrences = Array.filterMap(
      [...typed("reference.created")(created), ...typed("reference.removed")(removed)],
      (occurrence) =>
        Option.map(parseIntegrationRef(occurrence.externalRef), (identity) => ({
          ...occurrence,
          ...identity,
        })),
    );

    if (!Array.isNonEmptyReadonlyArray(occurrences)) return 0;

    const circle = yield* referenceCircle(options);

    if (circle === null) return 0;

    const candidates = yield* db.appInstall.findMany({
      where: {
        organizationId,
        status: { in: [...LIVE_APP_INSTALL_STATUSES] },
        app: { archivedAt: null },
        appId: { in: Array.dedupe(Array.map(occurrences, ({ appId }) => appId)) },
      },
      select: {
        id: true,
        appId: true,
        kind: true,
        memberId: true,
        scopes: true,
        version: { select: { manifest: true } },
      },
    });
    const readers = Array.filter(candidates, ({ scopes }) =>
      Array.contains(scopes, REFERENCE_EVENT_SCOPE),
    );
    const reach = yield* loadAppCircleReach(circle.id, readers);
    const installs = Array.filter(readers, appReachesCircle(circle, reach));
    const resources = yield* db.connectorResource.findMany({
      where: {
        organizationId,
        externalRef: { in: Array.dedupe(Array.map(occurrences, ({ externalRef }) => externalRef)) },
      },
      select: { externalRef: true, url: true, details: true },
    });
    const stored = HashMap.fromIterable(
      Array.map(
        resources,
        ({ details, externalRef, url }) =>
          [externalRef, { url, version: revisionOf(details) }] as const,
      ),
    );
    const events = Array.flatMap(
      occurrences,
      ({ appId, externalId, externalRef, kind, replyId, type }) =>
        pipe(
          Array.filter(
            installs,
            (install) =>
              install.appId === appId && manifestSubscribesTo(install.version.manifest, type),
          ),
          Array.filterMap((install) =>
            pipe(
              HashMap.get(stored, externalRef),
              Option.flatMap(({ url, version }) =>
                Schema.decodeUnknownOption(ReintersectAppReferenceOccurrenceDataSchema)({
                  reference: {
                    kind,
                    externalId,
                    url,
                    version,
                    circleId: circle.id,
                    conversationId,
                    replyId,
                  },
                }),
              ),
              Option.map((data) => ({ installId: install.id, event: { type, data } })),
            ),
          ),
        ),
    );

    yield* Effect.forEach(events, enqueueAppLifecycleDelivery, { discard: true });

    return events.length;
  },
);
