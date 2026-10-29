import type { ActivityDomainAct, ActivitySubjectRef } from "@reintersect/effect/schema";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Clock, Effect } from "effect";
import { applyActivityActs } from "./applyActs";
import { selectActivityRowsWhere } from "./rows";

interface CancelActivityRequestOptions {
  readonly requestIdentity: string;
  readonly subject?: ActivitySubjectRef;
}

const cancelRequestWhere = Effect.fn("activity.cancelRequestWhere")(function* ({
  requestIdentity,
  subject,
}: CancelActivityRequestOptions) {
  const at = yield* Clock.currentTimeMillis;
  const rows = yield* selectActivityRowsWhere({
    openRequestIdentity: requestIdentity,
    ...(subject === undefined
      ? {}
      : { subjectKeys: [activitySubjectKey(subject.kind, subject.id)] }),
  });

  yield* applyActivityActs(
    Array.map(
      rows,
      ({ row }): ActivityDomainAct => ({
        _tag: "requestCancelled",
        memberId: row.memberId,
        subject: row.subject,
        requestIdentity,
        at,
      }),
    ),
  );
});

export const cancelActivityRequest = (requestIdentity: string) =>
  cancelRequestWhere({ requestIdentity });

export const cancelSubjectRequest = (options: Required<CancelActivityRequestOptions>) =>
  cancelRequestWhere(options);

export const cancelSubjectRequests = Effect.fn("activity.cancelSubjectRequests")(function* (
  subject: ActivitySubjectRef,
) {
  const at = yield* Clock.currentTimeMillis;
  const rows = yield* selectActivityRowsWhere({
    subjectKeys: [activitySubjectKey(subject.kind, subject.id)],
  });

  yield* applyActivityActs(
    Array.flatMap(rows, ({ row }) =>
      Array.map(
        row.openRequests,
        ({ identity }): ActivityDomainAct => ({
          _tag: "requestCancelled",
          memberId: row.memberId,
          subject,
          requestIdentity: identity,
          at,
        }),
      ),
    ),
  );
});

interface CancelMemberRequestsOptions {
  readonly subject: ActivitySubjectRef;
  readonly memberIds: ReadonlyArray<string>;
  readonly requestIdentities: ReadonlyArray<string>;
}

export const cancelMemberRequests = Effect.fn("activity.cancelMemberRequests")(function* ({
  subject,
  memberIds,
  requestIdentities,
}: CancelMemberRequestsOptions) {
  if (Array.isEmptyReadonlyArray(memberIds) || Array.isEmptyReadonlyArray(requestIdentities)) {
    return;
  }

  const at = yield* Clock.currentTimeMillis;
  const rows = yield* selectActivityRowsWhere({
    memberIds,
    subjectKeys: [activitySubjectKey(subject.kind, subject.id)],
  });

  yield* applyActivityActs(
    Array.flatMap(rows, ({ row }) =>
      Array.map(
        Array.filter(row.openRequests, ({ identity }) =>
          Array.contains(requestIdentities, identity),
        ),
        ({ identity }): ActivityDomainAct => ({
          _tag: "requestCancelled",
          memberId: row.memberId,
          subject,
          requestIdentity: identity,
          at,
        }),
      ),
    ),
  );
});

export const endPromiseRequests = Effect.fn("activity.endPromiseRequests")(function* (
  memoryIds: ReadonlyArray<string>,
) {
  yield* Effect.forEach(memoryIds, (id) => cancelSubjectRequests({ kind: "promise", id }), {
    discard: true,
  });
});

interface AgentChatAccessOptions {
  readonly conversationId: string;
  readonly memberId: string;
}

export const loseAgentChatAccess = Effect.fn("activity.loseAgentChatAccess")(function* ({
  conversationId,
  memberId,
}: AgentChatAccessOptions) {
  const db = yield* PrismaService;

  const access = yield* db.memberAgentConversation.findFirst({
    where: {
      id: conversationId,
      OR: [
        { memberId },
        { sharedWithMembers: { some: { memberId } } },
        {
          sharedWithCircles: {
            some: {
              permission: { in: READABLE_SHARE_PERMISSIONS },
              team: { teamMembers: { some: { memberId, disabled: false } } },
            },
          },
        },
      ],
    },
    select: { id: true },
  });

  if (access !== null) return;

  yield* applyActivityActs([
    {
      _tag: "accessLost",
      memberId,
      subject: { kind: "agentChat", id: conversationId },
      at: yield* Clock.currentTimeMillis,
    },
  ]);
});

interface CircleAgentChatAccessOptions {
  readonly conversationId: string;
  readonly teamId: string;
}

export const loseCircleAgentChatAccess = Effect.fn("activity.loseCircleAgentChatAccess")(
  function* ({ conversationId, teamId }: CircleAgentChatAccessOptions) {
    const db = yield* PrismaService;

    const holders = yield* db.activityItem.findMany({
      where: {
        subjectKey: activitySubjectKey("agentChat", conversationId),
        member: { teamMember: { some: { teamId } } },
      },
      select: { memberId: true },
    });

    yield* Effect.forEach(
      holders,
      ({ memberId }) => loseAgentChatAccess({ conversationId, memberId }),
      { discard: true },
    );
  },
);
