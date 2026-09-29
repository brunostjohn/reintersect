import type { CircleAgentRoster } from "./contextTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, pipe } from "effect";
import { personLabel } from "#ai/execute/text";

export const CIRCLE_AGENT_ROSTER_LIMIT = 60;

const ROSTER_MEMBER_SELECT = {
  member: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
} as const;

interface LoadCircleAgentRosterOptions {
  readonly circleId: string;
  readonly priorityMemberIds: ReadonlyArray<string>;
}

export const loadCircleAgentRoster = Effect.fn("circleAgent.loadRoster")(function* ({
  circleId,
  priorityMemberIds,
}: LoadCircleAgentRosterOptions) {
  const db = yield* PrismaService;

  const active = { teamId: circleId, disabled: false, member: { deactivated: false } };
  const [priority, byName, total] = yield* Effect.all(
    [
      db.teamMember.findMany({
        where: { ...active, memberId: { in: [...priorityMemberIds] } },
        select: ROSTER_MEMBER_SELECT,
      }),
      db.teamMember.findMany({
        where: active,
        orderBy: [{ member: { user: { firstName: "asc" } } }, { memberId: "asc" }],
        take: CIRCLE_AGENT_ROSTER_LIMIT,
        select: ROSTER_MEMBER_SELECT,
      }),
      db.teamMember.count({ where: active }),
    ],
    { concurrency: "unbounded" },
  );
  const priorityOrder = Order.mapInput(Order.number, ({ member }: (typeof priority)[number]) =>
    Option.getOrElse(
      Array.findFirstIndex(priorityMemberIds, (memberId) => memberId === member.id),
      () => priorityMemberIds.length,
    ),
  );
  const members = pipe(
    [...Array.sort(priority, priorityOrder), ...byName],
    Array.map(({ member }) => ({ memberId: member.id, name: personLabel(member.user) })),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
    Array.take(CIRCLE_AGENT_ROSTER_LIMIT),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.roster_size": members.length,
    "circle_agent.roster_total": total,
  });

  return { members, overflow: Math.max(0, total - members.length) } satisfies CircleAgentRoster;
});
