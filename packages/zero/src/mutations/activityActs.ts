import type {
  ActivityDomainAct,
  ActivityRequestRecord,
  ActivityRow,
} from "@reintersect/effect/schema";
import { activitySubjectKey, applyActivityDomainAct } from "@reintersect/effect/schema";
import { Array, Effect, Option, Record } from "effect";
import {
  loadActivityBySubject,
  upsertActivityRequestRecords,
  writeActivityIfChanged,
} from "#mutations/activityRow";

interface ActFold {
  readonly row: Option.Option<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
}

const subjectKeyOf = ({ subject }: ActivityDomainAct) =>
  activitySubjectKey(subject.kind, subject.id);

const step = (fold: ActFold, act: ActivityDomainAct): ActFold => {
  const transition = applyActivityDomainAct({ act, row: fold.row });

  return { row: transition.row, records: Array.appendAll(fold.records, transition.records) };
};

const applySubjectActs = Effect.fn("activity.zero.applySubjectActs")(function* (
  acts: Array.NonEmptyReadonlyArray<ActivityDomainAct>,
) {
  const first = Array.headNonEmpty(acts);
  const activity = yield* loadActivityBySubject(first.memberId, subjectKeyOf(first));

  const folded = Array.reduce(
    acts,
    { row: Option.map(activity, ({ row }) => row), records: [] } satisfies ActFold,
    step,
  );

  yield* Effect.transposeMapOption(
    Option.all({ current: activity, row: folded.row }),
    ({ current, row }) => writeActivityIfChanged(current, { ...current, row }),
  );
  yield* upsertActivityRequestRecords(folded.records);
});

export const applyActivityActs = Effect.fn("activity.zero.applyActs")(function* (
  acts: ReadonlyArray<ActivityDomainAct>,
) {
  yield* Effect.forEach(
    Record.values(Array.groupBy(acts, (act) => `${act.memberId}:${subjectKeyOf(act)}`)),
    applySubjectActs,
    { discard: true },
  );
});
