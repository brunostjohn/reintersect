import type {
  LoadStoryReaderFactsOptions,
  StoryReaderFacts,
  StoryReaderGate,
} from "#storyAccess/types";
import { PrismaService } from "@reintersect/database/effect";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import {
  activeSessionMemberWhere,
  agentConversationAccessibleBy,
  teamAccessibleBy,
} from "#accessPolicies";

const containerIds = (gates: ReadonlyArray<StoryReaderGate>) => ({
  teamIds: pipe(
    gates,
    Array.filterMap((gate) => (gate._tag === "Circle" ? Option.some(gate.teamId) : Option.none())),
    Array.dedupe,
  ),
  agentChatIds: pipe(
    gates,
    Array.filterMap((gate) =>
      gate._tag === "AgentChat" ? Option.some(gate.agentConversationId) : Option.none(),
    ),
    Array.dedupe,
  ),
});

export const loadStoryReaderFacts = Effect.fn("storyAccess.loadReaderFacts")(function* ({
  session,
  gates,
}: LoadStoryReaderFactsOptions) {
  const db = yield* PrismaService;

  const { teamIds, agentChatIds } = containerIds(gates);
  const member = db.member.findFirst({
    where: activeSessionMemberWhere(session),
    select: { id: true },
  });
  const teams = Effect.if(Array.isNonEmptyReadonlyArray(teamIds), {
    onTrue: () =>
      db.team.findMany({
        where: { id: { in: teamIds }, ...teamAccessibleBy(session) },
        select: { id: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const agentChats = Effect.if(Array.isNonEmptyReadonlyArray(agentChatIds), {
    onTrue: () =>
      db.memberAgentConversation.findMany({
        where: {
          id: { in: agentChatIds },
          organizationId: session.orgId,
          AND: [agentConversationAccessibleBy(session)],
        },
        select: { id: true },
      }),
    onFalse: () => Effect.succeed([]),
  });

  const [activeMember, readableTeams, readableAgentChats] = yield* Effect.all(
    [member, teams, agentChats],
    { concurrency: "unbounded" },
  );

  return {
    memberId: session.memberId,
    organizationId: session.orgId,
    active: activeMember !== null,
    readableTeamIds: HashSet.fromIterable(Array.map(readableTeams, ({ id }) => id)),
    readableAgentChatIds: HashSet.fromIterable(Array.map(readableAgentChats, ({ id }) => id)),
  } satisfies StoryReaderFacts;
});
