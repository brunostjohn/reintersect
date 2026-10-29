import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  ReintersectSearchSubject,
  ReintersectStorySearchResult,
  StorySearchReach,
} from "#services/reintersectSearch/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { isCircleAgentReader } from "@reintersect/database/circleAgent";
import { agentChatStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, HashMap, HashSet, Option, pipe, Tuple } from "effect";
import { Audience, callerChatReaders, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import {
  agentChatSealed,
  readableStoriesWhere,
  STORY_AUDIENCE_SELECT,
  sharedChatReaders,
  storiesEveryReaderCanRead,
  storyGatesFor,
} from "#ai/tools/stories/access";
import { storyPermalink } from "#ai/tools/stories/links";
import { byId, excerpt } from "#services/reintersectSearch/format";

const STORY_RESULT_SELECT = {
  ...STORY_AUDIENCE_SELECT,
  emoji: true,
  title: true,
  phase: true,
  whereStands: true,
} satisfies Prisma.StorySelect;

const STORY_GATE_CHECK_CONCURRENCY = 4;

const everyChatReader = Effect.gen(function* () {
  const chatReaders = yield* sharedChatReaders;
  const readers = yield* callerChatReaders;

  return Option.orElse(chatReaders, () =>
    Option.map(readers, ({ conversationId }) =>
      StoryAudience.Gated({ gate: agentChatStoryGate(conversationId) }),
    ),
  );
});

export const storySearchReach = Effect.fn("ai.reintersectSearch.storyReach")(function* (
  subject: ReintersectSearchSubject,
) {
  const audience = yield* ToolAudience;
  const conversation = yield* Effect.serviceOption(AgentConversationContext);

  const chatReaders = yield* everyChatReader;
  const callerChatId = pipe(
    conversation,
    Option.filter(() => Audience.$is("Caller")(audience)),
    Option.flatMapNullable(({ conversationId }) => conversationId),
  );
  const sealed = yield* Option.match(callerChatId, {
    onNone: () => Effect.succeed(false),
    onSome: (conversationId) => agentChatSealed({ organizationId: subject.orgId, conversationId }),
  });

  if (sealed) return Option.none<StorySearchReach>();

  const personal =
    Audience.$is("Caller")(audience) && !isCircleAgentReader(subject) && Option.isNone(chatReaders);

  return Option.some<StorySearchReach>(personal ? "reader" : "ungated");
});

interface StoryHit {
  readonly hit: IndexedSearchHit;
  readonly storyId: string;
  readonly gate: Option.Option<string>;
}

const storyHitOf = (hit: IndexedSearchHit) =>
  pipe(
    Option.fromNullable(hit.storyId),
    Option.filter(() => hit._federation.indexUid === "stories"),
    Option.map((storyId): StoryHit => ({ hit, storyId, gate: Option.fromNullable(hit.gate) })),
  );

const authorizeStoryHits = Effect.fn("ai.reintersectSearch.authorizeStories")(function* (
  storyHits: Array.NonEmptyReadonlyArray<StoryHit>,
) {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;

  const readable = yield* readableStoriesWhere;
  const chatReaders = yield* everyChatReader;
  const stories = yield* db.story.findMany({
    where: {
      AND: [readable, { id: { in: Array.dedupe(Array.map(storyHits, ({ storyId }) => storyId)) } }],
    },
    select: STORY_RESULT_SELECT,
  });
  const everyReaderIds = yield* Effect.transposeMapOption(chatReaders, (readers) =>
    storiesEveryReaderCanRead({ organizationId: currentUser.orgId, readers, rows: stories }),
  );
  const shown = byId(
    Option.match(everyReaderIds, {
      onNone: () => stories,
      onSome: (allowed) => Array.filter(stories, ({ id }) => HashSet.has(allowed, id)),
    }),
  );
  const gatedStoryIds = pipe(
    storyHits,
    Array.filter(({ gate, storyId }) => Option.isSome(gate) && HashMap.has(shown, storyId)),
    Array.map(({ storyId }) => storyId),
    Array.dedupe,
  );
  const readableGates = yield* Effect.forEach(
    gatedStoryIds,
    (storyId) =>
      Effect.map(storyGatesFor(storyId), (gates) =>
        Tuple.make(storyId, HashSet.fromIterable<string>(gates)),
      ),
    { concurrency: STORY_GATE_CHECK_CONCURRENCY },
  ).pipe(Effect.map(HashMap.fromIterable));
  const gateReadable = ({ gate, storyId }: StoryHit) =>
    Option.match(gate, {
      onNone: () => true,
      onSome: (key) => Option.exists(HashMap.get(readableGates, storyId), HashSet.has(key)),
    });

  yield* Effect.annotateCurrentSpan({
    "search.stories.hit_count": storyHits.length,
    "search.stories.readable_count": HashMap.size(shown),
    "search.stories.gated_count": gatedStoryIds.length,
    "search.stories.shared_chat": Option.isSome(chatReaders),
  });

  return HashMap.fromIterable(
    Array.filterMap(storyHits, (storyHit) =>
      pipe(
        HashMap.get(shown, storyHit.storyId),
        Option.filter(() => gateReadable(storyHit)),
        Option.map((story) =>
          Tuple.make(storyHit.hit.id, {
            kind: "story" as const,
            storyId: story.id,
            emoji: story.emoji,
            excerpt: excerpt(storyHit.hit._formatted?.text),
            phase: story.phase,
            title: story.title,
            url: storyPermalink(story.id),
            whereStands: story.whereStands,
          } satisfies ReintersectStorySearchResult),
        ),
      ),
    ),
  );
});

interface HydrateStoriesOptions {
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

const noStories = HashMap.empty<string, ReintersectStorySearchResult>();

export const makeStoryResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateStories")(function* ({
    hits,
    subject,
  }: HydrateStoriesOptions) {
    const storyHits = Array.filterMap(hits, storyHitOf);

    if (!Array.isNonEmptyReadonlyArray(storyHits)) return noStories;

    return yield* authorizeStoryHits(storyHits).pipe(
      Effect.provideService(PrismaService, db),
      Effect.provideService(CurrentUser, subject),
    );
  });
