import type { ActivityOpenRequest } from "@reintersect/effect/schema";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { activityInstalled } from "#lib/notifications/activityGate";
import { markActivityUnavailable, settleActivityRequests } from "./settleRows";

interface RequestSettlement {
  readonly prefix: string;
  readonly settles: (id: string) => (request: ActivityOpenRequest) => boolean;
}

const REQUEST_SETTLEMENTS: ReadonlyArray<RequestSettlement> = [
  {
    prefix: "call::",
    settles:
      (id) =>
      ({ identity }) =>
        identity === `call:${id}:join`,
  },
  {
    prefix: "callMirror::",
    settles:
      (id) =>
      ({ identity }) =>
        identity === `mirror:${id}:join`,
  },
  { prefix: "agentConversation::", settles: () => () => true },
];

const AGENT_SHARE_KEY = /^agentConversation::([^:]+)::share::([^:]+)$/u;

interface AgentShareOptions {
  readonly conversationId: string;
  readonly memberId: string;
}

const markAgentShareUnavailable = Effect.fn("activity.markAgentShareUnavailable")(function* ({
  conversationId,
  memberId,
}: AgentShareOptions) {
  const db = yield* PrismaService;

  if (!(yield* activityInstalled)) return;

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

  yield* markActivityUnavailable({
    memberId,
    subjectKeys: [activitySubjectKey("agentChat", conversationId)],
    at: yield* Clock.currentTimeMillis,
  });
});

const settlementOf = (deleteKey: string) =>
  Option.orElse(
    Option.flatMap(
      Option.fromNullable(AGENT_SHARE_KEY.exec(deleteKey)),
      ([, conversationId, memberId]) =>
        conversationId === undefined || memberId === undefined
          ? Option.none()
          : Option.some(markAgentShareUnavailable({ conversationId, memberId })),
    ),
    () =>
      Option.map(
        Array.findFirst(REQUEST_SETTLEMENTS, ({ prefix }) => deleteKey.startsWith(prefix)),
        ({ prefix, settles }) =>
          settleActivityRequests({
            deleteKeys: [deleteKey],
            settles: settles(deleteKey.slice(prefix.length)),
          }),
      ),
  );

export const settleActivityForDeleteKeys = Effect.fn("activity.settleForDeleteKeys")(function* (
  deleteKeys: ReadonlyArray<string>,
) {
  yield* Effect.forEach(
    deleteKeys,
    (deleteKey) => Option.getOrElse(settlementOf(deleteKey), () => Effect.void),
    {
      discard: true,
    },
  );
});
