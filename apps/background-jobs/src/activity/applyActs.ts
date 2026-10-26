import type { ActivityDomainAct, ActivityRequestRecord } from "@reintersect/effect/schema";
import type { StoredActivity } from "./rows";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey, applyActivityDomainAct } from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, Option } from "effect";
import { lockActivitySubjects } from "#lib/notifications/activityRows";
import { knownActivityActorIds } from "./actors";
import { writeActivityRequestRecords } from "./requestRecords";
import { dedupeSubjectRefs, selectActivityRowsForUpdate } from "./rows";
import { writeActivityRows } from "./writeRows";

interface ActFold {
  readonly stored: HashMap.HashMap<string, StoredActivity>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
}

const refOf = ({ memberId, subject }: ActivityDomainAct) => ({
  memberId,
  subjectKey: activitySubjectKey(subject.kind, subject.id),
});

const keyOf = ({ memberId, subjectKey }: ReturnType<typeof refOf>) => `${memberId}:${subjectKey}`;

const storedKeyOf = (stored: StoredActivity) =>
  keyOf({ memberId: stored.row.memberId, subjectKey: stored.subjectKey });

const step = (fold: ActFold, act: ActivityDomainAct): ActFold => {
  const key = keyOf(refOf(act));
  const current = HashMap.get(fold.stored, key);
  const transition = applyActivityDomainAct({ act, row: Option.map(current, ({ row }) => row) });
  const stored = Option.match(Option.all({ current, row: transition.row }), {
    onNone: () => fold.stored,
    onSome: ({ current: previous, row }) => HashMap.set(fold.stored, key, { ...previous, row }),
  });

  return { stored, records: Array.appendAll(fold.records, transition.records) };
};

export const applyActivityActs = Effect.fn("activity.applyActs")(function* (
  acts: ReadonlyArray<ActivityDomainAct>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(acts)) return;

  const now = yield* Clock.currentTimeMillis;
  const refs = dedupeSubjectRefs(Array.map(acts, refOf));

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockActivitySubjects(refs);
      const existing = yield* selectActivityRowsForUpdate(refs);
      const before = HashMap.fromIterable(
        Array.map(existing, (stored) => [storedKeyOf(stored), stored] as const),
      );

      const fold = Array.reduce(acts, { stored: before, records: [] } satisfies ActFold, step);
      const writes = Array.filter(
        Array.fromIterable(HashMap.values(fold.stored)),
        (stored) =>
          !Option.exists(
            HashMap.get(before, storedKeyOf(stored)),
            (previous) => JSON.stringify(previous.row) === JSON.stringify(stored.row),
          ),
      );
      const knownActorIds = yield* knownActivityActorIds(writes);

      yield* writeActivityRows({ writes, knownActorIds, now });
      yield* writeActivityRequestRecords(fold.records);
      yield* Effect.annotateCurrentSpan({
        "activity.acts.count": acts.length,
        "activity.acts.rowsWritten": writes.length,
        "activity.acts.records": fold.records.length,
      });
    }),
  );
});
