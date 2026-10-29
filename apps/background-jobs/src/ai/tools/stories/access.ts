import {
  type ActivitySession,
  agentConversationAccessibleBy,
  circleAgentReaderCircleWhere,
  type Prisma,
  PrismaService,
  READABLE_SHARE_PERMISSIONS,
  storyAccessibleWhere,
} from "@reintersect/database";
import { isCircleAgentReader } from "@reintersect/database/circleAgent";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
  type StoryGate,
  StoryGateSchema,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Order, pipe, Schema } from "effect";
import { Audience, readableCircleWhere, sharedRepliesOnly, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { circleSealed, coversGate, filterCovered } from "#stories/access/covers";
import { audienceOf } from "#stories/assign/candidates";

const LIVE_STORY_WHERE = {
  dismissedAt: null,
  mergedIntoStoryId: null,
  archivedAt: null,
  composeState: null,
} satisfies Prisma.StoryWhereInput;

const NO_AGENT_CHAT = { id: { in: [] } } satisfies Prisma.MemberAgentConversationWhereInput;

const NO_STORY = { id: { in: [] } } satisfies Prisma.StoryWhereInput;

export const STORY_AUDIENCE_SELECT = {
  id: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
} satisfies Prisma.StorySelect;

type StoryAudienceRow = Prisma.StoryGetPayload<{ select: typeof STORY_AUDIENCE_SELECT }>;

const toolStoryAudience = (audience: Audience, memberId: string) =>
  StoryAudience.Gated({
    gate: Audience.$match(audience, {
      Caller: () => memberStoryGate(memberId),
      Circle: ({ circleId }) => circleStoryGate(circleId),
      Pair: ({ memberIds: [left, right] }) => pairStoryGate(left, right),
    }),
  });

const sharedWithReadableCircle = (team: Prisma.TeamWhereInput) =>
  ({
    deletedAt: null,
    parentId: null,
    sharedWithCircles: { some: { permission: { in: READABLE_SHARE_PERMISSIONS }, team } },
  }) satisfies Prisma.MemberAgentConversationWhereInput;

export const readableAgentChatWhere = Effect.gen(function* () {
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;

  const team = yield* readableCircleWhere(currentUser);
  const sharedOnly = yield* sharedRepliesOnly;

  return Audience.$match(audience, {
    Caller: () => agentConversationAccessibleBy(currentUser),
    Circle: () => (sharedOnly ? NO_AGENT_CHAT : sharedWithReadableCircle(team)),
    Pair: () => sharedWithReadableCircle(team),
  });
});

export interface AgentChatSealedOptions {
  readonly organizationId: string;
  readonly conversationId: string;
}

export const agentChatSealed = Effect.fn("ai.tools.stories.agentChatSealed")(function* ({
  organizationId,
  conversationId,
}: AgentChatSealedOptions) {
  const db = yield* PrismaService;

  const chat = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      initiatedFromPost: { select: { teamId: true } },
      sharedWithCircles: { select: { teamId: true } },
    },
  });
  const circleIds = Option.match(Option.fromNullable(chat), {
    onNone: () => Array.empty<string>(),
    onSome: ({ initiatedFromPost, sharedWithCircles }) =>
      Array.dedupe([
        ...Option.toArray(
          Option.map(Option.fromNullable(initiatedFromPost), ({ teamId }) => teamId),
        ),
        ...Array.map(sharedWithCircles, ({ teamId }) => teamId),
      ]),
  });
  const sealed = yield* Effect.exists(circleIds, (teamId) =>
    circleSealed({ organizationId, teamId }),
  );

  yield* Effect.annotateCurrentSpan({
    "agent_chat.circle_count": circleIds.length,
    "agent_chat.sealed": sealed,
  });

  return sealed;
});

const callerChatSealed = Effect.gen(function* () {
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;
  const conversation = yield* Effect.serviceOption(AgentConversationContext);

  const chatId = pipe(
    conversation,
    Option.filter(() => Audience.$is("Caller")(audience)),
    Option.flatMapNullable(({ conversationId }) => conversationId),
  );

  return yield* Option.match(chatId, {
    onNone: () => Effect.succeed(false),
    onSome: (conversationId) =>
      agentChatSealed({ organizationId: currentUser.orgId, conversationId }),
  });
});

const pairStoryArm = ([left, right]: readonly [string, string]) =>
  ({
    audienceKind: "pair",
    OR: [
      { audiencePairAId: left, audiencePairBId: right },
      { audiencePairAId: right, audiencePairBId: left },
    ],
  }) satisfies Prisma.StoryWhereInput;

const personStoriesWhere = (person: ActivitySession) =>
  ({ ...LIVE_STORY_WHERE, ...storyAccessibleWhere(person) }) satisfies Prisma.StoryWhereInput;

const circleAgentReaderStoriesWhere = (reader: ActivitySession) =>
  ({
    organizationId: reader.orgId,
    ...LIVE_STORY_WHERE,
    OR: [
      { audienceKind: "workspace" },
      { audienceKind: "circle", audienceTeam: circleAgentReaderCircleWhere(reader) },
      {
        audienceKind: "agentChat",
        audienceAgentConversation: sharedWithReadableCircle(circleAgentReaderCircleWhere(reader)),
      },
    ],
  }) satisfies Prisma.StoryWhereInput;

interface SharedAudienceStoriesOptions {
  readonly workspace: boolean;
  readonly pairArms: ReadonlyArray<Prisma.StoryWhereInput>;
}

const sharedAudienceStoriesWhere = Effect.fn("ai.tools.stories.sharedAudienceWhere")(function* ({
  workspace,
  pairArms,
}: SharedAudienceStoriesOptions) {
  const currentUser = yield* CurrentUser;

  const audienceTeam = yield* readableCircleWhere(currentUser);
  const audienceAgentConversation = yield* readableAgentChatWhere;

  return {
    organizationId: currentUser.orgId,
    ...LIVE_STORY_WHERE,
    OR: [
      ...(workspace ? [{ audienceKind: "workspace" as const }] : []),
      { audienceKind: "circle", audienceTeam },
      { audienceKind: "agentChat", audienceAgentConversation },
      ...pairArms,
    ],
  } satisfies Prisma.StoryWhereInput;
});

export const readableStoriesWhere = Effect.gen(function* () {
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;

  return yield* Audience.$match(audience, {
    Caller: () =>
      Effect.if(callerChatSealed, {
        onTrue: () => Effect.succeed(NO_STORY),
        onFalse: () =>
          Effect.succeed(
            isCircleAgentReader(currentUser)
              ? circleAgentReaderStoriesWhere(currentUser)
              : personStoriesWhere(currentUser),
          ),
      }),
    Circle: ({ circleId }) =>
      Effect.flatMap(
        coversGate({
          organizationId: currentUser.orgId,
          audience: StoryAudience.Gated({ gate: circleStoryGate(circleId) }),
          gate: Option.none(),
        }),
        (workspace) => sharedAudienceStoriesWhere({ workspace, pairArms: [] }),
      ),
    Pair: ({ memberIds }) =>
      sharedAudienceStoriesWhere({ workspace: true, pairArms: [pairStoryArm(memberIds)] }),
  });
}).pipe(Effect.withSpan("ai.tools.stories.readableWhere"));

export const conversationStoriesWhere = Effect.fn("ai.tools.stories.conversationWhere")(function* (
  conversationId: string,
) {
  const currentUser = yield* CurrentUser;

  const team = yield* readableCircleWhere(currentUser);
  const agentConversation = yield* readableAgentChatWhere;

  return {
    sources: {
      some: {
        state: "active",
        OR: [
          { kind: "conversation", postId: conversationId, post: { team } },
          { kind: "agentChat", agentConversationId: conversationId, agentConversation },
        ],
      },
    },
  } satisfies Prisma.StoryWhereInput;
});

export const sharedChatReaders = Effect.gen(function* () {
  const audience = yield* ToolAudience;
  const conversation = yield* Effect.serviceOption(AgentConversationContext);

  return pipe(
    conversation,
    Option.filter(({ memory }) => Audience.$is("Caller")(audience) && !memory.privateConversation),
    Option.flatMapNullable(({ conversationId }) => conversationId),
    Option.map((conversationId) =>
      StoryAudience.Gated({ gate: agentChatStoryGate(conversationId) }),
    ),
  );
});

const audienceGate = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Option.none<StoryGate>(),
    Gated: ({ gate }) => Option.some(gate),
  });

export interface EveryReaderOptions {
  readonly organizationId: string;
  readonly readers: StoryAudience;
  readonly rows: ReadonlyArray<StoryAudienceRow>;
}

export const storiesEveryReaderCanRead = Effect.fn("ai.tools.stories.everyReader")(function* ({
  organizationId,
  readers,
  rows,
}: EveryReaderOptions) {
  const gated = Array.filterMap(rows, (row) =>
    Option.map(audienceOf(row), (audience) => [row.id, audienceGate(audience)] as const),
  );

  if (!Array.isNonEmptyReadonlyArray(gated)) return HashSet.empty<string>();

  const covered = yield* filterCovered({
    organizationId,
    audience: readers,
    gates: Array.dedupe(Array.map(gated, ([, gate]) => gate)),
  });
  const coveredGates = HashSet.fromIterable(covered);
  const allowed = Array.filterMap(gated, ([storyId, gate]) =>
    Option.liftPredicate(storyId, () => HashSet.has(coveredGates, gate)),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.every_reader.candidate_count": rows.length,
    "stories.every_reader.allowed_count": allowed.length,
  });

  return HashSet.fromIterable(allowed);
});

export const storyGatesFor = Effect.fn("ai.tools.stories.gatesFor")(function* (storyId: string) {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;

  const sealed = yield* callerChatSealed;

  if (sealed) return Array.empty<StoryGate>();

  const sharedOnly = yield* sharedRepliesOnly;
  const chatReaders = yield* sharedChatReaders;
  const rows = yield* db.storyGate.findMany({ where: { storyId }, select: { gate: true } });
  const gates = Array.filterMap(rows, ({ gate }) =>
    Schema.decodeUnknownOption(StoryGateSchema)(gate),
  );

  if (!Array.isNonEmptyReadonlyArray(gates)) return Array.empty<StoryGate>();

  const covered = yield* filterCovered({
    organizationId: currentUser.orgId,
    audience: Option.getOrElse(chatReaders, () =>
      toolStoryAudience(audience, currentUser.memberId),
    ),
    gates: Array.map(gates, Option.some),
  });
  const sharedCircleGate = (gate: StoryGate) =>
    Audience.$is("Circle")(audience) && gate === circleStoryGate(audience.circleId);

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "story.gate_count": gates.length,
    "story.audience": audience._tag,
    "story.shared_chat": Option.isSome(chatReaders),
  });

  return pipe(
    Array.getSomes(covered),
    Array.filter((gate) => !sharedOnly || sharedCircleGate(gate)),
    Array.dedupe,
    Array.sort(Order.string),
  );
});
