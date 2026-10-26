import type { ActivityDomainAct, ActivitySubjectRef } from "@reintersect/effect/schema";
import type { StoredActivity } from "./rows";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey, settlesLegacyRequest } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { applyActivityActs } from "./applyActs";
import { lockActivitySubjects, selectActivityRowsWhere } from "./rows";

interface ResolveActivityRequestOptions {
  readonly subject: ActivitySubjectRef;
  readonly requestIdentity: string;
  readonly actorId?: string;
}

export const resolveActivityRequest = Effect.fn("activity.resolveRequest")(function* ({
  subject,
  requestIdentity,
  actorId,
}: ResolveActivityRequestOptions) {
  const db = yield* PrismaService;

  const at = yield* Clock.currentTimeMillis;
  const subjectKey = activitySubjectKey(subject.kind, subject.id);

  yield* db.$transaction(
    Effect.gen(function* () {
      const members = yield* db.activityItem.findMany({
        where: { subjectKey },
        select: { memberId: true },
      });
      const lockedMemberIds = Array.dedupe([
        ...Option.toArray(Option.fromNullable(actorId)),
        ...Array.map(members, ({ memberId }) => memberId),
      ]);

      yield* lockActivitySubjects(
        Array.map(lockedMemberIds, (memberId) => ({ memberId, subjectKey })),
      );
      const rows = yield* selectActivityRowsWhere({
        subjectKeys: [subjectKey],
        memberIds: lockedMemberIds,
      });

      yield* applyActivityActs(resolutionActs({ rows, subject, requestIdentity, actorId, at }));
    }),
  );
});

interface ResolutionActsOptions extends ResolveActivityRequestOptions {
  readonly rows: ReadonlyArray<StoredActivity>;
  readonly at: number;
}

const resolutionActs = ({ rows, subject, requestIdentity, actorId, at }: ResolutionActsOptions) => {
  const holders = Array.filterMap(rows, ({ row }) =>
    Array.some(
      row.openRequests,
      (request) =>
        request.identity === requestIdentity || settlesLegacyRequest(requestIdentity, request),
    )
      ? Option.some(row.memberId)
      : Option.none(),
  );
  const actor = Option.fromNullable(actorId);

  return [
    ...Array.map(
      Array.dedupe([...Option.toArray(actor), ...holders]),
      (memberId): ActivityDomainAct => ({
        _tag: "requestResolved",
        memberId,
        subject,
        requestIdentity,
        at,
      }),
    ),
    ...Option.toArray(
      Option.map(
        actor,
        (memberId): ActivityDomainAct => ({
          _tag: "readThrough",
          memberId,
          subject,
          position: null,
          at,
        }),
      ),
    ),
  ];
};

interface ResolveMemberActivityRequestOptions {
  readonly memberId: string;
  readonly subjects: ReadonlyArray<ActivitySubjectRef>;
  readonly requestIdentity: string;
}

export const resolveMemberActivityRequest = Effect.fn("activity.resolveMemberRequest")(function* ({
  memberId,
  subjects,
  requestIdentity,
}: ResolveMemberActivityRequestOptions) {
  const at = yield* Clock.currentTimeMillis;

  yield* applyActivityActs(
    Array.flatMap(
      subjects,
      (subject): ReadonlyArray<ActivityDomainAct> => [
        { _tag: "requestResolved", memberId, subject, requestIdentity, at },
        { _tag: "readThrough", memberId, subject, position: null, at },
      ],
    ),
  );
});
