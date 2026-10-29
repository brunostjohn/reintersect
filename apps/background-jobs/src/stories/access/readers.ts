import type {
  CircleIdsOptions,
  GateLoadOptions,
  ReadersOfAudienceOptions,
  ReadersOfGatesOptions,
} from "./types.ts";
import { type Prisma, PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import { ParsedStoryGate, parseStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, pipe, Record } from "effect";
import { Readers } from "./types.ts";

const activeTeamMemberWhere = (organizationId: string) =>
  ({
    disabled: false,
    member: { deactivated: false, organizationId },
    team: { orgId: organizationId },
  }) satisfies Prisma.TeamMemberWhereInput;

export const loadCircleReaders = Effect.fn("stories.access.loadCircleReaders")(function* ({
  organizationId,
  teamIds,
}: CircleIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(teamIds))
    return HashMap.empty<string, HashSet.HashSet<string>>();

  const memberships = yield* db.teamMember.findMany({
    where: { ...activeTeamMemberWhere(organizationId), teamId: { in: Array.dedupe(teamIds) } },
    select: { teamId: true, memberId: true },
  });

  return pipe(
    Array.groupBy(memberships, ({ teamId }) => teamId),
    Record.map((rows) => HashSet.fromIterable(Array.map(rows, ({ memberId }) => memberId))),
    Record.toEntries,
    HashMap.fromIterable,
  );
});

interface ActiveMemberIdsOptions {
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
}

const loadActiveMemberIds = Effect.fn("stories.access.loadActiveMemberIds")(function* ({
  organizationId,
  memberIds,
}: ActiveMemberIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return HashSet.empty<string>();

  const members = yield* db.member.findMany({
    where: { id: { in: Array.dedupe(memberIds) }, organizationId, deactivated: false },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(members, ({ id }) => id));
});

const loadAgentChatAccess = Effect.fn("stories.access.loadAgentChatAccess")(function* ({
  organizationId,
  ids,
}: GateLoadOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return [];

  return yield* db.memberAgentConversation.findMany({
    where: { id: { in: Array.dedupe(ids) }, organizationId, deletedAt: null, parentId: null },
    select: {
      id: true,
      memberId: true,
      sharedWithMembers: {
        where: { permission: { in: READABLE_SHARE_PERMISSIONS } },
        select: { memberId: true },
      },
      sharedWithCircles: {
        where: { permission: { in: READABLE_SHARE_PERMISSIONS }, team: { orgId: organizationId } },
        select: { teamId: true },
      },
    },
  });
});

export const readersOfGates = Effect.fn("stories.access.readersOfGates")(function* ({
  organizationId,
  gates,
}: ReadersOfGatesOptions) {
  const entries = Array.map(Array.dedupe(gates), (gate) => ({
    gate,
    parsed: parseStoryGate(gate),
  }));
  const agentChatIds = Array.flatMap(entries, ({ parsed }) =>
    ParsedStoryGate.$is("AgentChat")(parsed) ? [parsed.agentConversationId] : [],
  );

  const chats = yield* loadAgentChatAccess({ organizationId, ids: agentChatIds });
  const chatsById = HashMap.fromIterable(Array.map(chats, (chat) => [chat.id, chat] as const));
  const chatPeople = Array.flatMap(chats, ({ memberId, sharedWithMembers }) => [
    memberId,
    ...Array.map(sharedWithMembers, (grant) => grant.memberId),
  ]);
  const gatePeople = Array.flatMap(entries, ({ parsed }) =>
    ParsedStoryGate.$match(parsed, {
      Circle: () => [],
      Pair: ({ memberAId, memberBId }) => [memberAId, memberBId],
      AgentChat: () => [],
      Member: ({ memberId }) => [memberId],
    }),
  );
  const circleIds = Array.flatMap(entries, ({ parsed }) =>
    ParsedStoryGate.$is("Circle")(parsed) ? [parsed.teamId] : [],
  );
  const sharedCircleIds = Array.flatMap(chats, ({ sharedWithCircles }) =>
    Array.map(sharedWithCircles, ({ teamId }) => teamId),
  );

  const active = yield* loadActiveMemberIds({
    organizationId,
    memberIds: [...gatePeople, ...chatPeople],
  });
  const circleReaders = yield* loadCircleReaders({
    organizationId,
    teamIds: [...circleIds, ...sharedCircleIds],
  });

  const readersOfCircle = (teamId: string) =>
    Option.getOrElse(HashMap.get(circleReaders, teamId), () => HashSet.empty<string>());
  const activeAmong = (memberIds: ReadonlyArray<string>) =>
    HashSet.fromIterable(Array.filter(memberIds, (memberId) => HashSet.has(active, memberId)));

  const readersOf = (parsed: ParsedStoryGate) =>
    ParsedStoryGate.$match(parsed, {
      Circle: ({ teamId }) => readersOfCircle(teamId),
      Pair: ({ memberAId, memberBId }) => activeAmong([memberAId, memberBId]),
      Member: ({ memberId }) => activeAmong([memberId]),
      AgentChat: ({ agentConversationId }) =>
        Option.match(HashMap.get(chatsById, agentConversationId), {
          onNone: () => HashSet.empty<string>(),
          onSome: ({ memberId, sharedWithMembers, sharedWithCircles }) =>
            Array.reduce(
              sharedWithCircles,
              activeAmong([memberId, ...Array.map(sharedWithMembers, (grant) => grant.memberId)]),
              (readers, { teamId }) => HashSet.union(readers, readersOfCircle(teamId)),
            ),
        }),
    });

  return HashMap.fromIterable(
    Array.map(entries, ({ gate, parsed }) => [gate, readersOf(parsed)] as const),
  );
});

export const readersOfAudience = Effect.fn("stories.access.readersOfAudience")(function* ({
  organizationId,
  audience,
}: ReadersOfAudienceOptions) {
  if (StoryAudience.$is("Workspace")(audience)) return Readers.AllActiveMembers();

  const readers = yield* readersOfGates({ organizationId, gates: [audience.gate] });

  return Readers.Members({
    memberIds: Option.getOrElse(HashMap.get(readers, audience.gate), () => HashSet.empty<string>()),
  });
});
