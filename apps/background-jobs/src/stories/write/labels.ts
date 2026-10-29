import { PrismaService } from "@reintersect/database";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { whenAny } from "#stories/assign/rows";

export const UNNAMED_PERSON = "a person";

const WORKSPACE_AUDIENCE = "everyone in the workspace";

const UNNAMED_CIRCLE = "a private circle";

const UNTITLED_AGENT_CHAT = "a private agent chat";

export interface LoadMemberNamesOptions {
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const loadMemberNames = Effect.fn("stories.write.loadMemberNames")(function* ({
  organizationId,
  memberIds,
}: LoadMemberNamesOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(memberIds);
  const members = yield* whenAny(
    ids,
    db.member.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
    }),
  );

  const found = new Map(
    Array.map(members, ({ id, user }) => [id, userDisplayName(user, UNNAMED_PERSON)] as const),
  );

  return new Map(Array.map(ids, (id) => [id, found.get(id) ?? UNNAMED_PERSON] as const));
});

const gateMemberIds = (gate: ParsedStoryGate) =>
  ParsedStoryGate.$match(gate, {
    Circle: () => Array.empty<string>(),
    Pair: ({ memberAId, memberBId }) => [memberAId, memberBId],
    AgentChat: () => Array.empty<string>(),
    Member: ({ memberId }) => [memberId],
  });

export interface LoadPassLabelsOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly memberIds: ReadonlyArray<string>;
}

export const loadPassLabels = Effect.fn("stories.write.loadPassLabels")(function* ({
  organizationId,
  audience,
  gates,
  memberIds,
}: LoadPassLabelsOptions) {
  const db = yield* PrismaService;

  const audienceGate = StoryAudience.$match(audience, {
    Workspace: () => Array.empty<StoryGate>(),
    Gated: ({ gate }) => [gate],
  });
  const parsed = Array.map(
    Array.dedupe([...audienceGate, ...gates]),
    (gate) => [gate, parseStoryGate(gate)] as const,
  );
  const teamIds = Array.flatMap(parsed, ([, gate]) =>
    ParsedStoryGate.$is("Circle")(gate) ? [gate.teamId] : [],
  );
  const chatIds = Array.flatMap(parsed, ([, gate]) =>
    ParsedStoryGate.$is("AgentChat")(gate) ? [gate.agentConversationId] : [],
  );
  const teams = yield* whenAny(
    teamIds,
    db.team.findMany({
      where: { id: { in: teamIds }, orgId: organizationId },
      select: { id: true, name: true },
    }),
  );
  const chats = yield* whenAny(
    chatIds,
    db.memberAgentConversation.findMany({
      where: { id: { in: chatIds }, organizationId },
      select: { id: true, title: true },
    }),
  );
  const people = yield* loadMemberNames({
    organizationId,
    memberIds: [...memberIds, ...Array.flatMap(parsed, ([, gate]) => gateMemberIds(gate))],
  });

  const teamNames = new Map(Array.map(teams, ({ id, name }) => [id, name] as const));
  const chatTitles = new Map(Array.map(chats, ({ id, title }) => [id, title] as const));
  const nameOf = (memberId: string) => people.get(memberId) ?? UNNAMED_PERSON;
  const labelOf = (gate: ParsedStoryGate) =>
    ParsedStoryGate.$match(gate, {
      Circle: ({ teamId }) => teamNames.get(teamId) ?? UNNAMED_CIRCLE,
      Pair: ({ memberAId, memberBId }) => `${nameOf(memberAId)} and ${nameOf(memberBId)}`,
      AgentChat: ({ agentConversationId }) =>
        chatTitles.get(agentConversationId) ?? UNTITLED_AGENT_CHAT,
      Member: ({ memberId }) => nameOf(memberId),
    });

  return {
    audienceLabel: StoryAudience.$match(audience, {
      Workspace: () => WORKSPACE_AUDIENCE,
      Gated: ({ gate }) => {
        const parsedGate = parseStoryGate(gate);

        return ParsedStoryGate.$is("Circle")(parsedGate)
          ? `everyone in ${labelOf(parsedGate)}`
          : labelOf(parsedGate);
      },
    }),
    labels: {
      people,
      gates: new Map(
        Array.map(parsed, ([gate, parsedGate]) => [gate, labelOf(parsedGate)] as const),
      ),
    },
  };
});
