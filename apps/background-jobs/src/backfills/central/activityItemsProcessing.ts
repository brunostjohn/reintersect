import type { Prisma } from "@reintersect/database/generatedClient";
import type { ActivityItemFields, ActivityReasonEntry } from "@reintersect/effect/schema";
import type { ActivityClassification, ActivityFacts } from "#lib/notifications/types";
import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  activeEntries,
  activitySubjectKey,
  applyActivityEvent,
  isLegacyRequestEntry,
  legacyOpenRequest,
} from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import { activityKindOf } from "#lib/notifications/activityClassifier";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { decodeActivityDataFields } from "#lib/notifications/activityFields";
import {
  carriedNotificationsWhere,
  SURFACES_INCOMPLETE,
  surfacedWorkspaceIds,
} from "./activityItemsDiscovery";
import { workspaceFilter } from "./mediaDiscovery";

const CLASSIFY_CONCURRENCY = 4;

interface CarriedNotification {
  readonly id: string;
  readonly notificationType: string;
  readonly data: unknown;
  readonly deleteKeys: ReadonlyArray<string>;
  readonly isRead: boolean;
  readonly createdAt: Date;
}

interface Carried {
  readonly notification: CarriedNotification;
  readonly classification: ActivityClassification;
  readonly facts: ActivityFacts;
}

const classifyNotification = Effect.fn("backfills.activityItems.classify")(function* (
  memberId: string,
  notification: CarriedNotification,
) {
  const kind = activityKindOf(notification.notificationType);
  const fields = decodeActivityDataFields(notification.data);
  const facts = yield* loadActivityFacts(kind.facts, fields);

  return Option.map(
    kind.classify({ fields, memberId, facts }),
    (classification): Carried => ({ notification, classification, facts }),
  );
});

const loadKnownActorIds = Effect.fn("backfills.activityItems.knownActors")(function* (
  carried: ReadonlyArray<Carried>,
) {
  const db = yield* PrismaService;

  const actors = yield* db.member.findMany({
    where: {
      id: {
        in: Array.dedupe(
          Array.filterMap(carried, ({ classification }) =>
            Option.fromNullable(classification.actorId),
          ),
        ),
      },
    },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(actors, ({ id }) => id));
});

const reasonEntry = (
  { notification, classification }: Carried,
  knownActorIds: HashSet.HashSet<string>,
): ActivityReasonEntry => ({
  reason: classification.reason,
  tier: classification.tier,
  actorId: pipe(
    Option.fromNullable(classification.actorId),
    Option.filter((id) => HashSet.has(knownActorIds, id)),
    Option.getOrNull,
  ),
  at: notification.createdAt.getTime(),
  sourceKey: Option.getOrElse(classification.sourceKey, () => notification.id),
  target: classification.target,
  verb: classification.verb,
});

interface ActivityItemRowOptions {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly carried: ReadonlyArray<Carried>;
  readonly knownActorIds: HashSet.HashSet<string>;
}

const BY_TIME = Order.mapInput(
  Order.number,
  ({ entry }: { readonly entry: ActivityReasonEntry }) => entry.at,
);

const openRequestsOf = (
  item: ActivityItemFields,
  { subjectKind, subjectId }: Pick<ActivityClassification, "subjectKind" | "subjectId">,
) => {
  const openRequests = Array.filterMap(activeEntries(item), (entry) =>
    isLegacyRequestEntry(entry)
      ? Option.some(legacyOpenRequest({ kind: subjectKind, id: subjectId }, entry))
      : Option.none(),
  );

  return { openRequests, hasOpenRequest: openRequests.length > 0 };
};

const activityItemRow = ({
  memberId,
  subjectKey,
  carried,
  knownActorIds,
}: ActivityItemRowOptions) => {
  const candidates = Array.sort(
    Array.map(carried, (candidate) => ({
      candidate,
      entry: reasonEntry(candidate, knownActorIds),
    })),
    BY_TIME,
  );
  const unread = Array.filter(carried, ({ notification }) => !notification.isRead).length;
  const merged = Array.reduce(
    candidates,
    Option.none<ActivityItemFields>(),
    (existing, { entry }) => Option.some(applyActivityEvent({ existing, entry, now: entry.at })),
  );
  const deleteKeys = Array.reduce(candidates, Array.empty<string>(), (keys, { candidate }) =>
    Array.union(keys, candidate.notification.deleteKeys),
  );

  return Option.flatMap(merged, (item) =>
    Option.map(
      Array.findFirst(
        candidates,
        ({ entry }) =>
          entry.tier === item.tier && entry.reason === item.reason && entry.at === item.reasonAt,
      ),
      ({ candidate: { notification, classification, facts } }) =>
        ({
          id: `act_${notification.id}`,
          memberId,
          subjectKey,
          subjectKind: classification.subjectKind,
          subjectId: classification.subjectId,
          circleId: Option.getOrNull(facts.circleId),
          postId: Option.getOrNull(facts.cardId),
          title: Option.getOrNull(facts.title),
          titleByMachine: Option.isSome(facts.title) && facts.titleByMachine,
          agentKind: Option.getOrNull(facts.agentKind),
          tier: item.tier,
          reason: item.reason,
          reasonActorId: item.reasonActorId,
          reasonAt: new Date(item.reasonAt),
          reasons: Array.map(item.reasons, (reason) => ({ ...reason })),
          sourceKeys: [...item.sourceKeys],
          deleteKeys,
          primaryVerb: item.primaryVerb,
          target: item.target,
          urgency: item.urgency,
          state: unread > 0 ? "new" : "seen",
          seenAt: unread > 0 ? null : new Date(item.lastEventAt),
          lastEventAt: new Date(item.lastEventAt),
          newCount: Math.max(unread, 1),
          unread: unread > 0,
          readAt: unread > 0 ? null : new Date(item.lastEventAt),
          ...openRequestsOf(item, classification),
        }) satisfies Prisma.ActivityItemCreateManyInput,
    ),
  );
};

export const processActivityItems = Effect.fn("backfills.activityItems.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("memberId", request.target.id);

  const member = yield* db.member
    .findFirst({
      where: {
        id: request.target.id,
        createdAt: { lte: request.cutoff },
        organizationId: workspaceFilter(request.scope),
      },
      select: { id: true, organizationId: true, deactivated: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(member))
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
  if (member.value.deactivated) return { status: "skipped", reason: "member_deactivated" } as const;

  const { organizationId } = member.value;
  const surfaced = yield* surfacedWorkspaceIds([organizationId]);

  if (!HashSet.has(surfaced, organizationId))
    return { status: "skipped", reason: SURFACES_INCOMPLETE } as const;

  const memberId = member.value.id;
  const notifications = yield* db.notification.findMany({
    where: { ...carriedNotificationsWhere(request.cutoff), memberId },
    select: {
      id: true,
      notificationType: true,
      data: true,
      deleteKeys: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  const classified = yield* Effect.forEach(
    notifications,
    (notification) => classifyNotification(memberId, notification),
    { concurrency: CLASSIFY_CONCURRENCY },
  );
  const carried = Array.getSomes(classified);
  const knownActorIds = yield* loadKnownActorIds(carried);
  const rows = pipe(
    Array.groupBy(carried, ({ classification }) =>
      activitySubjectKey(classification.subjectKind, classification.subjectId),
    ),
    Record.toEntries,
    Array.filterMap(([subjectKey, group]) =>
      activityItemRow({ memberId, subjectKey, carried: group, knownActorIds }),
    ),
  );
  const written = yield* db.activityItem.createMany({ data: rows, skipDuplicates: true });

  if (written.count === 0) return { status: "skipped", reason: "nothing_to_write" } as const;

  return {
    status: "succeeded",
    metrics: { items: written.count, notifications: notifications.length },
  } as const;
});
