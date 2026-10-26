import type { ActivityAct, ActivitySignalKind } from "@reintersect/effect/schema";
import type { BridgedEvent } from "#activity/bridge";
import type { ActivitySubjectRef } from "#activity/rows";
import type { ActivityClassification, ActivityFacts } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  ActivitySignalKindSchema,
  AGENT_QUESTION_REASONS,
  activitySubjectKey,
  settleActivitySources,
  settleLegacyActivityAct,
  withoutActivityRequestReasons,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { bridgeSignal } from "#activity/bridge";
import { recordActivityMemberSignals } from "#activity/recordSignals";
import { selectActivityRowsBySourceKeys, selectActivityRowsForUpdate } from "#activity/rows";
import { updateActivityRowsWhere } from "#activity/updateRows";
import { activityKindOf } from "./activityClassifier";
import { loadActivityFacts } from "./activityFacts";
import { decodeActivityDataFields } from "./activityFields";

export interface PlannedActivity {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly classification: ActivityClassification;
}

export interface ActivityPlan {
  readonly kind: Option.Option<ActivitySignalKind>;
  readonly facts: ActivityFacts;
  readonly deleteKeys: ReadonlyArray<string>;
  readonly events: ReadonlyArray<PlannedActivity>;
  readonly actorRefs: ReadonlyArray<ActivitySubjectRef>;
}

interface PlanActivityOptions {
  readonly notificationType: string;
  readonly data: unknown;
  readonly deleteKeys: ReadonlyArray<string>;
  readonly memberIds: ReadonlyArray<string>;
  readonly actorId?: string | undefined;
}

const ACTOR_ACTS: ReadonlyArray<ActivityAct> = ["reply"];

export const planActivity = Effect.fn("activity.plan")(function* ({
  notificationType,
  data,
  deleteKeys,
  memberIds,
  actorId,
}: PlanActivityOptions) {
  const kind = activityKindOf(notificationType);
  const fields = decodeActivityDataFields(data);

  const facts = yield* loadActivityFacts(kind.facts, fields);
  const events = Array.filterMap(memberIds, (memberId) =>
    Option.map(
      kind.classify({ fields, memberId, facts }),
      (classification): PlannedActivity => ({
        memberId,
        subjectKey: activitySubjectKey(classification.subjectKind, classification.subjectId),
        classification,
      }),
    ),
  );

  const actorRefs = Option.match(
    Option.all({
      actor: Option.fromNullable(actorId),
      refsOf: Option.fromNullable(kind.actorRefs),
    }),
    {
      onNone: () => [],
      onSome: ({ actor, refsOf }) => refsOf({ actorId: actor, memberIds }),
    },
  );

  return {
    kind: Schema.decodeUnknownOption(ActivitySignalKindSchema)(notificationType),
    facts,
    deleteKeys,
    events,
    actorRefs,
  } satisfies ActivityPlan;
});

const knownMemberIds = Effect.fn("activity.knownMembers")(function* (ids: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const members = yield* db.member.findMany({
    where: { id: { in: Array.dedupe(ids) } },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(members, ({ id }) => id));
});

interface RecordActivityOptions {
  readonly plan: ActivityPlan;
  readonly sourceKeyByMemberId: HashMap.HashMap<string, string>;
}

const bridgedEvents = Effect.fn("activity.bridgedEvents")(function* ({
  plan,
  sourceKeyByMemberId,
}: RecordActivityOptions) {
  const actors = yield* knownMemberIds(
    Array.filterMap(plan.events, ({ classification }) =>
      Option.fromNullable(classification.actorId),
    ),
  );

  return Array.filterMap(plan.events, ({ memberId, classification }) =>
    Option.map(
      Option.orElse(classification.sourceKey, () => HashMap.get(sourceKeyByMemberId, memberId)),
      (sourceKey): BridgedEvent => ({
        memberId,
        classification,
        sourceKey,
        actorId: pipe(
          Option.fromNullable(classification.actorId),
          Option.filter((id) => HashSet.has(actors, id)),
          Option.getOrNull,
        ),
      }),
    ),
  );
});

export const recordActivity = Effect.fn("activity.record")(function* (
  options: RecordActivityOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const { plan } = options;

  yield* db.$transaction(
    Effect.gen(function* () {
      const events = yield* bridgedEvents(options);
      const signals = Option.match(plan.kind, {
        onNone: () => [],
        onSome: (kind) =>
          Array.map(
            events,
            bridgeSignal({ kind, facts: plan.facts, deleteKeys: plan.deleteKeys, occurredAt: now }),
          ),
      });

      yield* recordActivityMemberSignals(signals);
      yield* clearActivityForActs({ refs: plan.actorRefs, acts: ACTOR_ACTS });
    }),
  );
});

interface RemoveActivityBySourceKeysOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly sourceKeys: ReadonlyArray<string>;
}

export const removeActivityBySourceKeys = Effect.fn("activity.removeBySourceKeys")(function* ({
  memberIds,
  sourceKeys,
}: RemoveActivityBySourceKeysOptions) {
  const now = yield* Clock.currentTimeMillis;

  yield* updateActivityRowsWhere({
    select: selectActivityRowsBySourceKeys({ memberIds, sourceKeys }),
    update: (row) => settleActivitySources({ row, sourceKeys, now }),
  });
});

interface ClearActivityForActsOptions {
  readonly refs: ReadonlyArray<ActivitySubjectRef>;
  readonly acts: ReadonlyArray<ActivityAct>;
}

export const clearActivityForActs = Effect.fn("activity.clearForActs")(function* ({
  refs,
  acts,
}: ClearActivityForActsOptions) {
  if (Array.isEmptyReadonlyArray(refs)) return;

  const now = yield* Clock.currentTimeMillis;

  yield* updateActivityRowsWhere({
    lock: refs,
    select: selectActivityRowsForUpdate(refs),
    update: (row) =>
      row.deletedAt === null
        ? Array.reduce(acts, row, (current, act) =>
            settleLegacyActivityAct({ row: current, act, now }),
          )
        : row,
  });
});

export const clearAgentQuestionForAll = Effect.fn("activity.clearAgentQuestionForAll")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const subjectKey = activitySubjectKey("agentChat", conversationId);
  const holders = yield* db.activityItem.findMany({
    where: { subjectKey, deletedAt: null, hasOpenRequest: true },
    select: { memberId: true },
  });
  const refs = Array.map(holders, ({ memberId }) => ({ memberId, subjectKey }));

  yield* updateActivityRowsWhere({
    lock: refs,
    select: selectActivityRowsForUpdate(refs),
    update: (row) => withoutActivityRequestReasons(row, AGENT_QUESTION_REASONS),
  });
});
