import type {
  ActivityAdmissionOutcome,
  ActivityLinkFocus,
  ActivityMemberSignal,
  ActivityRequestAdmission,
  ActivityRequestRecord,
  ActivitySignal,
  ActivitySubjectContext,
} from "@reintersect/effect/schema";
import type { StoredActivity } from "./rows";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  activityLinkFocusOf,
  activitySubjectKey,
  admitActivitySignal,
  memberSignalsOf,
  placementOfEntry,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { knownActivityActorIds } from "./actors";
import { selectActivityRequestRecords } from "./requestRecords";
import { dedupeSubjectRefs, lockActivitySubjects, selectActivityRowsForUpdate } from "./rows";
import { writeActivityRows } from "./writeRows";

export interface ActivitySignalInput {
  readonly signal: ActivityMemberSignal;
  readonly context: ActivitySubjectContext;
  readonly deleteKeys: ReadonlyArray<string>;
}

export interface RecordedActivitySignal {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly focus: ActivityLinkFocus;
  readonly revisedSummary: Option.Option<{
    readonly revision: number;
    readonly generationCount: number;
  }>;
  readonly outcome: ActivityAdmissionOutcome;
  readonly request: ActivityRequestAdmission;
}

interface Fold {
  readonly stored: HashMap.HashMap<string, StoredActivity>;
  readonly changed: HashSet.HashSet<string>;
  readonly recorded: ReadonlyArray<RecordedActivitySignal>;
}

const keyOf = (memberId: string, subjectKey: string) => `${memberId}:${subjectKey}`;

const subjectKeyOf = ({ subject }: ActivityMemberSignal) =>
  activitySubjectKey(subject.kind, subject.id);

const mergedContext = (
  current: ActivitySubjectContext,
  next: ActivitySubjectContext,
): ActivitySubjectContext => ({
  circleId: next.circleId ?? current.circleId,
  cardId: next.cardId ?? current.cardId,
  title: next.title ?? current.title,
  titleByMachine: next.title === null ? current.titleByMachine : next.titleByMachine,
  agentKind: next.agentKind ?? current.agentKind,
});

const entryOf = (signal: ActivityMemberSignal) => ({
  reason: signal.reason,
  tier: signal.tier,
  actorId: signal.actorId,
  at: signal.occurredAt,
  sourceKey: signal.occurrenceKey,
  target: signal.target,
  verb: signal.verb,
});

const isApplied = (outcome: ActivityAdmissionOutcome) =>
  outcome === "applied" || outcome === "alreadyRead" || outcome === "replayed";

const ACTIVITY_DELETE_KEYS_MAX = 50;

const step =
  (records: ReadonlyArray<ActivityRequestRecord>) =>
  (fold: Fold, { signal, context, deleteKeys }: ActivitySignalInput): Fold => {
    const subjectKey = subjectKeyOf(signal);
    const key = keyOf(signal.memberId, subjectKey);
    const current = HashMap.get(fold.stored, key);
    const admission = admitActivitySignal({
      signal,
      row: Option.map(current, ({ row }) => row),
      records,
      rowId: Option.match(current, { onNone: () => createId(), onSome: ({ row }) => row.id }),
    });
    const recorded = Array.append(fold.recorded, {
      memberId: signal.memberId,
      subjectKey,
      focus: activityLinkFocusOf(signal),
      revisedSummary: Option.filter(
        Option.map(admission.row, (row) => ({
          revision: row.summaryRevision,
          generationCount: row.summaryGenerationCount,
        })),
        ({ revision }) =>
          revision >
          Option.match(current, { onNone: () => 0, onSome: ({ row }) => row.summaryRevision }),
      ),
      outcome: admission.outcome,
      request: admission.request,
    });

    if (!isApplied(admission.outcome)) return { ...fold, recorded };

    const next = Option.map(
      admission.row,
      (row): StoredActivity => ({
        row,
        subjectKey,
        context: Option.match(current, {
          onNone: () => context,
          onSome: (stored) => mergedContext(stored.context, context),
        }),
        placement: Option.match(current, {
          onNone: () => placementOfEntry(entryOf(signal)),
          onSome: ({ placement }) => placement,
        }),
        deleteKeys: Array.takeRight(
          Array.union(
            Option.match(current, { onNone: () => [], onSome: (stored) => stored.deleteKeys }),
            deleteKeys,
          ),
          ACTIVITY_DELETE_KEYS_MAX,
        ),
        snoozedReason: Option.flatMapNullable(current, ({ snoozedReason }) => snoozedReason).pipe(
          Option.getOrNull,
        ),
      }),
    );

    return Option.match(next, {
      onNone: () => ({ ...fold, recorded }),
      onSome: (stored) => ({
        stored: HashMap.set(fold.stored, key, stored),
        changed: HashSet.add(fold.changed, key),
        recorded,
      }),
    });
  };

const outcomeCounts = (recorded: ReadonlyArray<RecordedActivitySignal>) => ({
  "activity.signals.members": recorded.length,
  "activity.signals.applied": Array.filter(recorded, ({ outcome }) => outcome === "applied").length,
  "activity.signals.alreadyRead": Array.filter(recorded, ({ outcome }) => outcome === "alreadyRead")
    .length,
  "activity.signals.replayed": Array.filter(recorded, ({ outcome }) => outcome === "replayed")
    .length,
  "activity.signals.belowDeleteBoundary": Array.filter(
    recorded,
    ({ outcome }) => outcome === "belowDeleteBoundary",
  ).length,
  "activity.signals.settledOnArrival": Array.filter(
    recorded,
    ({ request }) => request === "settledOnArrival",
  ).length,
});

export const recordActivityMemberSignals = Effect.fn("activity.recordMemberSignals")(function* (
  inputs: ReadonlyArray<ActivitySignalInput>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(inputs)) return [];

  const now = yield* Clock.currentTimeMillis;
  const refs = dedupeSubjectRefs(
    Array.map(inputs, ({ signal }) => ({
      memberId: signal.memberId,
      subjectKey: subjectKeyOf(signal),
    })),
  );
  const identities = Array.filterMap(inputs, ({ signal }) =>
    Option.map(Option.fromNullable(signal.request), ({ identity }) => ({
      memberId: signal.memberId,
      requestIdentity: identity,
    })),
  );

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockActivitySubjects(refs);
      const existing = yield* selectActivityRowsForUpdate(refs);
      const records = yield* selectActivityRequestRecords(identities);

      const fold = Array.reduce(
        inputs,
        {
          stored: HashMap.fromIterable(
            Array.map(
              existing,
              (stored) => [keyOf(stored.row.memberId, stored.subjectKey), stored] as const,
            ),
          ),
          changed: HashSet.empty<string>(),
          recorded: [],
        } satisfies Fold,
        step(records),
      );
      const writes = Array.filterMap(Array.fromIterable(fold.changed), (key) =>
        HashMap.get(fold.stored, key),
      );
      const knownActorIds = yield* knownActivityActorIds(writes);

      yield* writeActivityRows({ writes, knownActorIds, now });
      yield* Effect.annotateCurrentSpan(outcomeCounts(fold.recorded));

      return fold.recorded;
    }),
  );
});

export const recordActivitySignals = (signals: ReadonlyArray<ActivitySignal>) =>
  recordActivityMemberSignals(
    Array.flatMap(signals, (signal) =>
      Array.map(memberSignalsOf(signal), (member) => ({
        signal: member,
        context: signal.context,
        deleteKeys: [],
      })),
    ),
  );

export const interruptibleMembers = (recorded: ReadonlyArray<RecordedActivitySignal>) =>
  pipe(
    recorded,
    Array.filter(({ request }) => request === "open"),
    Array.map(({ memberId, subjectKey, focus }) => [memberId, { subjectKey, focus }] as const),
    HashMap.fromIterable,
  );
