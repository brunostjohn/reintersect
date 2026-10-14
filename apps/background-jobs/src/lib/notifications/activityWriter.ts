import type { ActivityAct, ActivityItemFields } from "@reintersect/effect/schema";
import type { ActivityItemRow, ActivitySubjectRef } from "./activityRows";
import type { ActivityClassification, ActivityFacts } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  AGENT_QUESTION_REASONS,
  activitySubjectKey,
  applyActivityEvent,
  clearActivityOnAct,
  removeActivityReasons,
  removeActivitySources,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { activityKindOf } from "./activityClassifier";
import { loadActivityFacts } from "./activityFacts";
import { decodeActivityDataFields } from "./activityFields";
import {
  lockActivitySubjects,
  selectActivityItemsBySourceKeys,
  selectActivityItemsForUpdate,
  writeActivityItemRows,
} from "./activityRows";

export interface PlannedActivity {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly classification: ActivityClassification;
}

export interface ActivityPlan {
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

  return { facts, deleteKeys, events, actorRefs } satisfies ActivityPlan;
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

const refOf = ({ memberId, subjectKey }: ActivitySubjectRef) => ({ memberId, subjectKey });

const rowKey = ({ memberId, subjectKey }: ActivitySubjectRef) => `${memberId}:${subjectKey}`;

const writeActivityEvents = Effect.fn("activity.writeEvents")(function* ({
  plan,
  sourceKeyByMemberId,
}: RecordActivityOptions) {
  if (Array.isEmptyReadonlyArray(plan.events)) return;

  const now = yield* Clock.currentTimeMillis;
  const actors = yield* knownMemberIds(
    Array.filterMap(plan.events, ({ classification }) =>
      Option.fromNullable(classification.actorId),
    ),
  );
  const refs = Array.map(plan.events, refOf);

  yield* lockActivitySubjects(refs);
  const existing = HashMap.fromIterable(
    Array.map(yield* selectActivityItemsForUpdate(refs), (row) => [rowKey(row), row] as const),
  );

  const rows = Array.filterMap(plan.events, (event) =>
    Option.map(
      Option.orElse(event.classification.sourceKey, () =>
        HashMap.get(sourceKeyByMemberId, event.memberId),
      ),
      (sourceKey): ActivityItemRow => {
        const { classification } = event;
        const actorId = pipe(
          Option.fromNullable(classification.actorId),
          Option.filter((id) => HashSet.has(actors, id)),
          Option.getOrNull,
        );
        const current = HashMap.get(existing, rowKey(event));
        const fields = applyActivityEvent({
          existing: current,
          entry: {
            reason: classification.reason,
            tier: classification.tier,
            actorId,
            at: now,
            sourceKey,
            target: classification.target,
            verb: classification.verb,
          },
          now,
        });

        return {
          ...fields,
          id: Option.match(current, { onNone: () => createId(), onSome: ({ id }) => id }),
          memberId: event.memberId,
          subjectKey: event.subjectKey,
          subjectKind: classification.subjectKind,
          subjectId: classification.subjectId,
          circleId: Option.getOrElse(plan.facts.circleId, () =>
            Option.match(current, { onNone: () => null, onSome: ({ circleId }) => circleId }),
          ),
          postId: Option.getOrElse(plan.facts.cardId, () =>
            Option.match(current, { onNone: () => null, onSome: ({ postId }) => postId }),
          ),
          title: Option.getOrElse(plan.facts.title, () =>
            Option.match(current, { onNone: () => null, onSome: ({ title }) => title }),
          ),
          agentKind: Option.getOrElse(plan.facts.agentKind, () =>
            Option.match(current, { onNone: () => null, onSome: ({ agentKind }) => agentKind }),
          ),
          titleByMachine: Option.match(plan.facts.title, {
            onNone: () => Option.exists(current, ({ titleByMachine }) => titleByMachine),
            onSome: () => plan.facts.titleByMachine,
          }),
          deleteKeys: Array.union(
            Option.match(current, { onNone: () => [], onSome: ({ deleteKeys }) => deleteKeys }),
            plan.deleteKeys,
          ),
        };
      },
    ),
  );

  yield* writeActivityItemRows(rows);
});

export const recordActivity = Effect.fn("activity.record")(function* (
  options: RecordActivityOptions,
) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* writeActivityEvents(options);
      yield* clearActivityForActs({ refs: options.plan.actorRefs, acts: ACTOR_ACTS });
    }),
  );
});

const withFields = (row: ActivityItemRow, fields: ActivityItemFields): ActivityItemRow => ({
  ...row,
  ...fields,
});

interface RemoveActivityBySourceKeysOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly sourceKeys: ReadonlyArray<string>;
}

export const removeActivityBySourceKeys = Effect.fn("activity.removeBySourceKeys")(function* ({
  memberIds,
  sourceKeys,
}: RemoveActivityBySourceKeysOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.$transaction(
    Effect.gen(function* () {
      const rows = yield* selectActivityItemsBySourceKeys({ memberIds, sourceKeys });

      yield* writeActivityItemRows(
        Array.map(rows, (row) =>
          withFields(row, removeActivitySources({ existing: row, sourceKeys, now })),
        ),
      );
    }),
  );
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

  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockActivitySubjects(refs);
      const rows = yield* selectActivityItemsForUpdate(refs);

      yield* writeActivityItemRows(
        Array.map(
          Array.filter(rows, ({ state }) => state !== "done"),
          (row) =>
            withFields(
              row,
              Array.reduce<ActivityAct, ActivityItemFields>(acts, row, (current, act) =>
                clearActivityOnAct({ existing: current, act, now }),
              ),
            ),
        ),
      );
    }),
  );
});

const holdsAgentQuestion = ({ state, reasons }: ActivityItemRow) =>
  state !== "done" &&
  Array.some(reasons, ({ reason }) => Array.contains(AGENT_QUESTION_REASONS, reason));

export const clearAgentQuestionForAll = Effect.fn("activity.clearAgentQuestionForAll")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const subjectKey = activitySubjectKey("agentChat", conversationId);

  yield* db.$transaction(
    Effect.gen(function* () {
      const holders = yield* db.activityItem.findMany({
        where: { subjectKey, state: { not: "done" } },
        select: { memberId: true },
      });
      const refs = Array.map(holders, ({ memberId }) => ({ memberId, subjectKey }));

      yield* lockActivitySubjects(refs);
      const rows = yield* selectActivityItemsForUpdate(refs);

      yield* writeActivityItemRows(
        Array.map(Array.filter(rows, holdsAgentQuestion), (row) =>
          withFields(
            row,
            removeActivityReasons({ existing: row, reasons: AGENT_QUESTION_REASONS, now }),
          ),
        ),
      );
    }),
  );
});
