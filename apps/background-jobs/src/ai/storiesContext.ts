import type { StoryContextLine } from "#ai/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { agentChatStoryGate, STORY_UNGATED_KEY, StoryAudience } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, type Context, Effect, HashSet, Option, pipe, String } from "effect";
import { personLabel } from "#ai/execute/text";
import { promptContextValue } from "#ai/prompts/index";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import {
  agentChatSealed,
  conversationStoriesWhere,
  readableStoriesWhere,
  STORY_AUDIENCE_SELECT,
  storiesEveryReaderCanRead,
} from "#ai/tools/stories/access";
import { storyPermalink } from "#ai/tools/stories/links";
import { StoryContextSource } from "#ai/types";
import { spokenList } from "#circleAgent/promptSections";
import { circleSealed } from "#stories/access/covers";
import { whenAny } from "#stories/assign/rows";
import { STORY_PHASE_LABELS } from "#stories/write/renderEvidence";
import { loadWaitingPersonNames, storyWaitingOn } from "#stories/write/waitingPeople";

export const STORY_CONTEXT_LIMIT = 3;

export const STORY_CONTEXT_CANDIDATES = 20;

const UNTITLED_STORY = "Untitled story";

const STORY_CONTEXT_SELECT = {
  ...STORY_AUDIENCE_SELECT,
  emoji: true,
  title: true,
  phase: true,
  waitingOnMemberIds: true,
  waitingOnPersonIds: true,
  waitingOnProbablePersonIds: true,
  waitingOnLabel: true,
  whereStands: true,
} satisfies Prisma.StorySelect;

export type StoryContextRow = Prisma.StoryGetPayload<{ select: typeof STORY_CONTEXT_SELECT }>;

const shownValue = (value: string | null) =>
  pipe(
    Option.fromNullable(value),
    Option.map(promptContextValue),
    Option.filter(String.isNonEmpty),
  );

const headline = ({ emoji, title }: StoryContextRow) =>
  Array.join(
    [
      ...Option.toArray(shownValue(emoji)),
      Option.getOrElse(shownValue(title), () => UNTITLED_STORY),
    ],
    " ",
  );

interface WaitingNames {
  readonly memberNames: ReadonlyMap<string, string>;
  readonly personNames: ReadonlyMap<string, string>;
}

const phaseLine = (row: StoryContextRow, { memberNames, personNames }: WaitingNames) => {
  if (row.phase !== "waiting") return STORY_PHASE_LABELS[row.phase];

  return Array.match(
    storyWaitingOn({
      memberIds: row.waitingOnMemberIds,
      people: {
        personIds: row.waitingOnPersonIds,
        probablePersonIds: row.waitingOnProbablePersonIds,
      },
      label: Option.getOrNull(shownValue(row.waitingOnLabel)),
      memberNames,
      personNames,
    }),
    {
      onNonEmpty: (people) => `Waiting on ${spokenList(people, "and")}`,
      onEmpty: () => STORY_PHASE_LABELS.waiting,
    },
  );
};

const contextText = (row: StoryContextRow, names: WaitingNames) =>
  Array.join(
    [`${headline(row)}: ${phaseLine(row, names)}.`, ...Option.toArray(shownValue(row.whereStands))],
    " ",
  );

export interface StoryContextLineOptions extends WaitingNames {
  readonly row: StoryContextRow;
  readonly url: string;
}

export const storyContextLine = ({ row, url, ...names }: StoryContextLineOptions) =>
  ({ storyId: row.id, url, text: contextText(row, names) }) satisfies StoryContextLine;

const sourceWhere = StoryContextSource.$match({
  Conversation: ({ conversationId }) => conversationStoriesWhere(conversationId),
  DirectMessages: ({ memberIds: [left, right] }) =>
    Effect.succeed({
      sources: {
        some: {
          state: "active",
          kind: "dmWindow",
          OR: [
            { dmMemberAId: left, dmMemberBId: right },
            { dmMemberAId: right, dmMemberBId: left },
          ],
        },
      },
    } satisfies Prisma.StoryWhereInput),
  SharedConversations: ({ conversationIds }) =>
    Effect.map(
      Effect.flatMap(CurrentUser, readableCircleWhere),
      (team) =>
        ({
          audienceKind: "workspace",
          AND: Array.map(
            conversationIds,
            (postId): Prisma.StoryWhereInput => ({
              sources: {
                some: {
                  state: "active",
                  kind: "conversation",
                  postId,
                  gateKey: STORY_UNGATED_KEY,
                  post: { team },
                },
              },
            }),
          ),
        }) satisfies Prisma.StoryWhereInput,
    ),
});

const sourceConversationId = StoryContextSource.$match({
  Conversation: ({ conversationId }) => Option.some(conversationId),
  DirectMessages: () => Option.none<string>(),
  SharedConversations: () => Option.none<string>(),
});

interface WaitingNamesOptions {
  readonly organizationId: string;
  readonly rows: ReadonlyArray<StoryContextRow>;
}

const loadWaitingNames = Effect.fn("ai.storiesContext.waitingNames")(function* ({
  organizationId,
  rows,
}: WaitingNamesOptions) {
  const db = yield* PrismaService;

  const waiting = Array.filter(rows, ({ phase }) => phase === "waiting");
  const memberIds = Array.dedupe(
    Array.flatMap(waiting, ({ waitingOnMemberIds }) => waitingOnMemberIds),
  );
  const members = yield* whenAny(
    memberIds,
    db.member.findMany({
      where: { id: { in: memberIds }, organizationId, deactivated: false },
      select: { id: true, user: { select: { firstName: true, lastName: true } } },
    }),
  );
  const people = yield* loadWaitingPersonNames({
    organizationId,
    personIds: Array.flatMap(waiting, ({ waitingOnPersonIds }) => waitingOnPersonIds),
  });

  return {
    memberNames: new Map(Array.map(members, ({ id, user }) => [id, personLabel(user)] as const)),
    personNames: new Map(
      Array.filterMap(people, ([id, name]) =>
        Option.map(shownValue(name), (shown) => [id, shown] as const),
      ),
    ),
  } satisfies WaitingNames;
});

export interface StoryContextLinesOptions {
  readonly reader: Context.Tag.Service<typeof CurrentUser>;
  readonly audience: Audience;
  readonly source: StoryContextSource;
  readonly everyReaderOf?: StoryAudience;
}

export const storyContextLines = Effect.fn("ai.storiesContext.lines")(
  function* ({ reader, audience, source, everyReaderOf }: StoryContextLinesOptions) {
    const db = yield* PrismaService;

    const sealed = yield* Audience.$match(audience, {
      Caller: () =>
        Option.match(sourceConversationId(source), {
          onNone: () => Effect.succeed(false),
          onSome: (conversationId) =>
            agentChatSealed({ organizationId: reader.orgId, conversationId }),
        }),
      Pair: () => Effect.succeed(false),
      Circle: ({ circleId }) => circleSealed({ organizationId: reader.orgId, teamId: circleId }),
    });

    yield* Effect.annotateCurrentSpan("stories.context.sealed", sealed);

    if (sealed) return Array.empty<StoryContextLine>();

    const narrowing = Option.fromNullable(everyReaderOf);
    const readable = yield* readableStoriesWhere;
    const belongsTo = yield* sourceWhere(source);
    const candidates = yield* db.story.findMany({
      where: { AND: [readable, belongsTo] },
      select: STORY_CONTEXT_SELECT,
      orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
      take: Option.isSome(narrowing) ? STORY_CONTEXT_CANDIDATES : STORY_CONTEXT_LIMIT,
    });
    const everyReaderIds = yield* Effect.transposeMapOption(narrowing, (readers) =>
      storiesEveryReaderCanRead({ organizationId: reader.orgId, readers, rows: candidates }),
    );
    const rows = pipe(
      Option.match(everyReaderIds, {
        onNone: () => candidates,
        onSome: (allowed) => Array.filter(candidates, ({ id }) => HashSet.has(allowed, id)),
      }),
      Array.take(STORY_CONTEXT_LIMIT),
    );
    const names = yield* loadWaitingNames({ organizationId: reader.orgId, rows });

    yield* Effect.annotateCurrentSpan({
      "stories.context.candidate_count": candidates.length,
      "stories.context.count": rows.length,
      "stories.context.source": source._tag,
      "stories.context.audience": audience._tag,
      "stories.context.every_reader": Option.isSome(narrowing),
    });

    return Array.map(rows, (row) =>
      storyContextLine({ row, ...names, url: storyPermalink(row.id) }),
    );
  },
  (effect, { reader, audience }) =>
    effect.pipe(
      Effect.provideService(ToolAudience, audience),
      Effect.provideService(CurrentUser, reader),
      Effect.catchTag("PrismaConnectionError", (cause) =>
        Effect.logWarning("Left the story context out after a failed lookup", { cause }).pipe(
          Effect.as(Array.empty<StoryContextLine>()),
        ),
      ),
    ),
);

export interface AgentChatStoryLinesOptions {
  readonly chatId: string;
  readonly privateConversation: boolean;
  readonly user: Context.Tag.Service<typeof CurrentUser>;
}

export const agentChatStoryLines = ({
  chatId,
  privateConversation,
  user,
}: AgentChatStoryLinesOptions) =>
  storyContextLines({
    reader: user,
    audience: Audience.Caller(),
    source: StoryContextSource.Conversation({ conversationId: chatId }),
    everyReaderOf: privateConversation
      ? undefined
      : StoryAudience.Gated({ gate: agentChatStoryGate(chatId) }),
  });
