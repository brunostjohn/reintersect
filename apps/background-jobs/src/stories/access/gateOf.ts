import type {
  AgentChatGateFacts,
  AgentChatShare,
  CircleIdsOptions,
  CodingSessionGateFacts,
  ConversationGateFacts,
  DmWindowGateFacts,
  GateLoadOptions,
  UnitGate,
} from "./types.ts";
import { type Prisma, PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import {
  agentChatStoryGate,
  CONNECT_RECEIVING_PEER_STATUSES,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";
import { loadCircleReaders } from "./readers.ts";
import { CallPlace } from "./types.ts";

const WIDEST_SHARE_FIRST = Order.combine(
  Order.mapInput(
    Order.reverse(Order.number),
    ({ activeMemberCount }: AgentChatShare) => activeMemberCount,
  ),
  Order.mapInput(Order.string, ({ teamId }: AgentChatShare) => teamId),
);

export const IMPORTED_SHARED_CHANNEL_GROUP = {
  channels: { some: { sharedWithTeamIds: { isEmpty: false } } },
} satisfies Prisma.ChatImportGroupWhereInput;

export const gateOfConversation = (
  { teamId }: ConversationGateFacts,
  ungatedCircleIds: HashSet.HashSet<string>,
) =>
  pipe(
    teamId,
    Option.liftPredicate((circleId: string) => !HashSet.has(ungatedCircleIds, circleId)),
    Option.map(circleStoryGate),
  );

export const gateOfCall = (place: CallPlace, ungatedCircleIds: HashSet.HashSet<string>) =>
  CallPlace.$match(place, {
    Circle: ({ teamId }) => gateOfConversation({ teamId }, ungatedCircleIds),
    Pair: ({ memberAId, memberBId }) => Option.some(pairStoryGate(memberAId, memberBId)),
  });

export const gateOfDmWindow = ({ memberAId, memberBId }: DmWindowGateFacts) =>
  Option.some(pairStoryGate(memberAId, memberBId));

export const gateOfAgentChat = (
  { agentConversationId, shares }: AgentChatGateFacts,
  ungatedCircleIds: HashSet.HashSet<string>,
) =>
  Array.some(shares, ({ teamId }) => HashSet.has(ungatedCircleIds, teamId))
    ? Option.none<StoryGate>()
    : pipe(
        shares,
        Array.filter(({ activeMemberCount }) => activeMemberCount > 0),
        Array.sort(WIDEST_SHARE_FIRST),
        Array.head,
        Option.match({
          onNone: () => agentChatStoryGate(agentConversationId),
          onSome: ({ teamId }) => circleStoryGate(teamId),
        }),
        Option.some,
      );

export const gateOfCodingSession = ({ memberId }: CodingSessionGateFacts) =>
  Option.some(memberStoryGate(memberId));

export const loadUngatedCircleIds = Effect.fn("stories.access.loadUngatedCircleIds")(function* ({
  organizationId,
  teamIds,
}: CircleIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(teamIds)) return HashSet.empty<string>();

  const circles = yield* db.team.findMany({
    where: {
      orgId: organizationId,
      id: { in: Array.dedupe(teamIds) },
      visibility: "public",
      external: false,
      chatImportGroups: { none: IMPORTED_SHARED_CHANNEL_GROUP },
      OR: [
        { connectPeer: { is: null } },
        { connectPeer: { is: { status: { notIn: [...CONNECT_RECEIVING_PEER_STATUSES] } } } },
      ],
    },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(circles, ({ id }) => id));
});

export const loadConversationGates = Effect.fn("stories.access.loadConversationGates")(function* ({
  organizationId,
  ids,
}: GateLoadOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, UnitGate>();

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: Array.dedupe(ids) }, team: { orgId: organizationId } },
    select: { id: true, teamId: true },
  });
  const ungated = yield* loadUngatedCircleIds({
    organizationId,
    teamIds: Array.map(posts, ({ teamId }) => teamId),
  });

  return HashMap.fromIterable(
    Array.map(posts, ({ id, teamId }) => [id, gateOfConversation({ teamId }, ungated)] as const),
  );
});

export const loadCallGates = Effect.fn("stories.access.loadCallGates")(function* ({
  organizationId,
  ids,
}: GateLoadOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, UnitGate>();

  const calls = yield* db.call.findMany({
    where: { id: { in: Array.dedupe(ids) }, organizationId },
    select: { id: true, teamId: true, dmMemberAId: true, dmMemberBId: true },
  });
  const placed = Array.filterMap(calls, ({ id, teamId, dmMemberAId, dmMemberBId }) =>
    pipe(
      Option.map(Option.fromNullable(teamId), (circleId) => CallPlace.Circle({ teamId: circleId })),
      Option.orElse(() =>
        Option.map(
          Option.all([Option.fromNullable(dmMemberAId), Option.fromNullable(dmMemberBId)]),
          ([memberAId, memberBId]) => CallPlace.Pair({ memberAId, memberBId }),
        ),
      ),
      Option.map((place) => ({ id, place })),
    ),
  );
  const ungated = yield* loadUngatedCircleIds({
    organizationId,
    teamIds: Array.flatMap(placed, ({ place }) =>
      CallPlace.$is("Circle")(place) ? [place.teamId] : [],
    ),
  });

  return HashMap.fromIterable(
    Array.map(placed, ({ id, place }) => [id, gateOfCall(place, ungated)] as const),
  );
});

export const loadAgentChatGates = Effect.fn("stories.access.loadAgentChatGates")(function* ({
  organizationId,
  ids,
}: GateLoadOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, UnitGate>();

  const chats = yield* db.memberAgentConversation.findMany({
    where: { id: { in: Array.dedupe(ids) }, organizationId, deletedAt: null, parentId: null },
    select: {
      id: true,
      sharedWithCircles: {
        where: { permission: { in: READABLE_SHARE_PERMISSIONS }, team: { orgId: organizationId } },
        select: { teamId: true },
      },
    },
  });
  const sharedCircleIds = Array.flatMap(chats, ({ sharedWithCircles }) =>
    Array.map(sharedWithCircles, ({ teamId }) => teamId),
  );
  const ungated = yield* loadUngatedCircleIds({ organizationId, teamIds: sharedCircleIds });
  const readers = yield* loadCircleReaders({
    organizationId,
    teamIds: Array.filter(sharedCircleIds, (teamId) => !HashSet.has(ungated, teamId)),
  });

  const share = (teamId: string) => ({
    teamId,
    activeMemberCount: Option.match(HashMap.get(readers, teamId), {
      onNone: () => 0,
      onSome: HashSet.size,
    }),
  });

  return HashMap.fromIterable(
    Array.map(chats, ({ id, sharedWithCircles }) => {
      const shares = Array.map(sharedWithCircles, ({ teamId }) => share(teamId));

      return [id, gateOfAgentChat({ agentConversationId: id, shares }, ungated)] as const;
    }),
  );
});
