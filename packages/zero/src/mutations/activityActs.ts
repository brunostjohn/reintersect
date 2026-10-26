import type {
  ActivityDomainAct,
  ActivityOpenRequest,
  ActivityReason,
  ActivityRequestRecord,
  ActivityRow,
  ActivitySubjectRef,
} from "@reintersect/effect/schema";
import {
  activitySubjectKey,
  applyActivityDomainAct,
  withOpenRequests,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Record } from "effect";
import {
  loadActivityBySubject,
  upsertActivityRequestRecords,
  writeActivityIfChanged,
} from "#mutations/activityRow";

interface ActFold {
  readonly row: Option.Option<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
}

const subjectKeyOf = ({ subject }: { readonly subject: ActivitySubjectRef }) =>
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

export interface MemberSubjectOptions {
  readonly memberId: string;
  readonly subject: ActivitySubjectRef;
}

const readThroughAt = ({ memberId, subject }: MemberSubjectOptions, at: number) => ({
  _tag: "readThrough" as const,
  memberId,
  subject,
  position: null,
  at,
});

export interface ResolveMemberRequestOptions extends MemberSubjectOptions {
  readonly actorId: string;
  readonly requestIdentity: string;
  readonly settledBy: "requestResolved" | "requestCancelled";
}

export const resolveMemberRequest = Effect.fn("activity.zero.resolveMemberRequest")(function* ({
  actorId,
  settledBy,
  requestIdentity,
  ...target
}: ResolveMemberRequestOptions) {
  const at = yield* Clock.currentTimeMillis;

  yield* applyActivityActs([
    { _tag: settledBy, ...target, requestIdentity, at },
    ...(actorId === target.memberId ? [readThroughAt(target, at)] : []),
  ]);
});

export interface ResolveRowRequestsOptions extends MemberSubjectOptions {
  readonly owns: (requestIdentity: string) => boolean;
}

export const resolveRowRequests = Effect.fn("activity.zero.resolveRowRequests")(function* ({
  owns,
  ...target
}: ResolveRowRequestsOptions) {
  const at = yield* Clock.currentTimeMillis;
  const activity = yield* loadActivityBySubject(target.memberId, subjectKeyOf(target));
  const identities = Option.match(activity, {
    onNone: () => [],
    onSome: ({ row }) =>
      Array.filterMap(row.openRequests, ({ identity }) =>
        owns(identity) ? Option.some(identity) : Option.none(),
      ),
  });

  yield* applyActivityActs([
    ...Array.map(identities, (requestIdentity) => ({
      _tag: "requestResolved" as const,
      ...target,
      requestIdentity,
      at,
    })),
    readThroughAt(target, at),
  ]);
});

export interface DropRowRequestsOptions extends MemberSubjectOptions {
  readonly reasons: ReadonlyArray<ActivityReason>;
}

export const dropRowRequests = Effect.fn("activity.zero.dropRowRequests")(function* ({
  reasons,
  ...target
}: DropRowRequestsOptions) {
  const at = yield* Clock.currentTimeMillis;
  const activity = yield* loadActivityBySubject(target.memberId, subjectKeyOf(target));

  yield* Effect.transposeMapOption(activity, (current) => {
    const dropped = withOpenRequests(
      current.row,
      Array.filter(
        current.row.openRequests,
        ({ reason }: ActivityOpenRequest) => !Array.contains(reasons, reason),
      ),
    );
    const read = applyActivityDomainAct({
      act: readThroughAt(target, at),
      row: Option.some(dropped),
    });

    return writeActivityIfChanged(current, {
      ...current,
      row: Option.getOrElse(read.row, () => dropped),
    });
  });
});
