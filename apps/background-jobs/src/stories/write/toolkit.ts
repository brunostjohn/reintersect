import type { Tool } from "@effect/ai";
import type { MemoryScope } from "@reintersect/agent-memory";
import type { PrismaService } from "@reintersect/database";
import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { ToolExecuteOptions, ToolExecuteParams } from "#circleAgent/ledgerRun";
import type {
  StoryReadContent,
  StoryReadContentOptions,
  StoryReader,
  StoryReadFactsBundle,
  StoryReadScope,
  StoryToolRead,
} from "#stories/write/loopTypes";
import type { ReadLoadOptions } from "#stories/write/readLoaders";
import type { ApplyReadOptions } from "#stories/write/readRecords";
import { Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Either, identity, Option, Record, Ref, Runtime, Schema } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { ReadCircleChat, ReadCircleChatLive } from "#ai/tools/circleChat/index";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { ExploreRelations, ExploreRelationsLive } from "#ai/tools/exploreRelations";
import { GetCall, GetCallLive } from "#ai/tools/getCall";
import { GetCalls, GetCallsLive } from "#ai/tools/getCalls";
import { GetConversations, GetConversationsLive } from "#ai/tools/getConversations";
import { GetStories, GetStoriesLive } from "#ai/tools/getStories";
import { ReadCallChat, ReadCallChatLive } from "#ai/tools/readCallChat";
import { ReadCallTranscript, ReadCallTranscriptLive } from "#ai/tools/readCallTranscript";
import { ReadConversation, ReadConversationLive } from "#ai/tools/readConversation";
import { ReadStory, ReadStoryLive } from "#ai/tools/readStory";
import { SearchMemories, SearchMemoriesLive } from "#ai/tools/searchMemories";
import { SearchReintersect, SearchReintersectLive } from "#ai/tools/searchReintersect";
import { toolExecutionFailure } from "#circleAgent/ledgerRun";
import { withReadTimeout } from "#circleAgent/toolTimeout";
import { hasDiscordContent } from "#stories/write/discordContent";
import {
  loadCallFacts,
  loadCallListFacts,
  loadCircleChatFacts,
  loadConversationListFacts,
  loadConversationReadFacts,
  loadMemoryReadFacts,
  loadSearchFacts,
} from "#stories/write/readLoaders";
import { applyMemories, memoryContent } from "#stories/write/readMemories";
import {
  applyConversationList,
  applySearch,
  conversationListContent,
  decodeRead,
  STORY_SEARCH_KINDS,
  searchContent,
} from "#stories/write/readRecords";
import {
  applyStoryList,
  applyStoryRead,
  loadStoryListFacts,
  loadStoryReadFacts,
  storyListContent,
  storyReadContent,
} from "#stories/write/readStories";
import {
  applyCallText,
  applyCircleChat,
  applyContainerOnly,
  applyConversationRead,
  circleChatContent,
  conversationReadContent,
  noReadContent,
} from "#stories/write/readThreads";

export const StoryReadToolkit = Toolkit.make(
  SearchReintersect,
  GetConversations,
  ReadConversation,
  ReadCircleChat,
  GetCalls,
  GetCall,
  ReadCallTranscript,
  ReadCallChat,
  SearchMemories,
  ExploreRelations,
  GetStories,
  ReadStory,
);

type StoryReadToolkitTools = (typeof StoryReadToolkit)["tools"];

export type StoryReadToolServices =
  | Exclude<
      Tool.Requirements<StoryReadToolkitTools[keyof StoryReadToolkitTools]>,
      CurrentUser | AgentConversationContext
    >
  | PrismaService;

export const StoryReadToolkitLive = StoryReadToolkit.toLayer(
  Effect.succeed({
    SearchReintersect: SearchReintersectLive,
    GetConversations: GetConversationsLive,
    ReadConversation: ReadConversationLive,
    ReadCircleChat: ReadCircleChatLive,
    GetCalls: GetCallsLive,
    GetCall: GetCallLive,
    ReadCallTranscript: ReadCallTranscriptLive,
    ReadCallChat: ReadCallChatLive,
    SearchMemories: SearchMemoriesLive,
    ExploreRelations: ExploreRelationsLive,
    GetStories: GetStoriesLive,
    ReadStory: ReadStoryLive,
  } satisfies Toolkit.HandlersFrom<StoryReadToolkitTools>),
);

export const STORY_READ_TOOL_NAMES = Record.keys(StoryReadToolkit.tools);

const UNCHECKED_READ_MESSAGE =
  "This read couldn't be checked against who the story is for, so it returned nothing. Write from what you already have, or try another read.";

const SearchInput = Schema.Struct({ kinds: Schema.optional(Schema.Array(Schema.String)) });

export const citableSearchInput = (input: unknown) =>
  Option.match(decodeRead(SearchInput)(input), {
    onNone: () => input,
    onSome: (decoded) => ({
      ...decoded,
      kinds: Array.match(
        Array.intersection(decoded.kinds ?? STORY_SEARCH_KINDS, STORY_SEARCH_KINDS),
        {
          onEmpty: () => [...STORY_SEARCH_KINDS],
          onNonEmpty: identity,
        },
      ),
    }),
  });

type RunCheckedPromise<R> = <A, E>(
  effect: Effect.Effect<A, E, R>,
  options?: { readonly signal?: AbortSignal },
) => Promise<A>;

export interface CheckedReadToolOptions<R> {
  readonly original: AiSdkTool;
  readonly prepare: (input: unknown) => unknown;
  readonly check: (read: StoryToolRead) => Effect.Effect<unknown, unknown, R>;
  readonly runPromise: RunCheckedPromise<R>;
}

export const checkedReadTool = <R>({
  original,
  prepare,
  check,
  runPromise,
}: CheckedReadToolOptions<R>): AiSdkTool =>
  Option.match(Option.fromNullable(original.execute), {
    onNone: () => original,
    onSome: (execute) => ({
      ...original,
      execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) => {
        const input = prepare(params);
        const output: unknown = await execute.call(original, input, options);

        return Either.getOrThrowWith(
          await runPromise(check({ input, output }).pipe(Effect.either), {
            signal: options.abortSignal,
          }),
          () => toolExecutionFailure(UNCHECKED_READ_MESSAGE),
        );
      },
    }),
  });

interface ReadCheck<E, R> {
  readonly load: (options: ReadLoadOptions) => Effect.Effect<StoryReadFactsBundle, E, R>;
  readonly apply: (options: ApplyReadOptions) => Effect.Effect<unknown>;
  readonly content: (options: StoryReadContentOptions) => StoryReadContent;
}

export interface BuildStoryReadToolsOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly reader: StoryReader;
  readonly memoryScopes: ReadonlyArray<MemoryScope>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly scope: StoryReadScope;
  readonly privateReads: Ref.Ref<boolean>;
}

export const buildStoryReadTools = Effect.fn("stories.write.readTools")(function* ({
  organizationId,
  storyId,
  reader,
  memoryScopes,
  sensitiveValues,
  scope,
  privateReads,
}: BuildStoryReadToolsOptions) {
  const runtime = yield* Effect.runtime<StoryReadToolServices>();

  const runPromise = Runtime.runPromise(runtime);
  const conversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make(memoryScopes),
      privateConversation: false,
      participantMemberIds: [],
      assistantMessageId: yield* Ref.make(""),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues,
      codingEnabled: false,
      connectedCircle: false,
      repositories: [],
    },
  };
  const built = yield* effectToolkitToAiSdkToolset({
    toolkit: StoryReadToolkit,
    runtime,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(CurrentUser, reader),
        Effect.provideService(ToolAudience, Audience.Caller()),
        Effect.provideService(AgentConversationContext, conversation),
      ),
  }).pipe(Effect.provide(StoryReadToolkitLive));

  const checked = <E>(
    original: AiSdkTool,
    { load, apply, content }: ReadCheck<E, StoryReadToolServices>,
    prepare: (input: unknown) => unknown = identity,
  ) =>
    withReadTimeout({
      original: checkedReadTool({
        original,
        prepare,
        check: (read) =>
          Effect.gen(function* () {
            const facts = yield* load({ organizationId, read });
            const shown = yield* apply({ ...read, facts, scope });
            const discord = yield* hasDiscordContent(content({ output: shown, facts }));

            yield* Effect.when(Ref.set(privateReads, true), () => discord);

            return shown;
          }),
        runPromise,
      }),
      runPromise,
    });

  const tools: ToolSet = {
    SearchReintersect: checked(
      built.SearchReintersect,
      { load: loadSearchFacts, apply: applySearch, content: searchContent },
      citableSearchInput,
    ),
    GetConversations: checked(built.GetConversations, {
      load: loadConversationListFacts,
      apply: applyConversationList,
      content: conversationListContent,
    }),
    ReadConversation: checked(built.ReadConversation, {
      load: loadConversationReadFacts,
      apply: applyConversationRead,
      content: conversationReadContent,
    }),
    ReadCircleChat: checked(built.ReadCircleChat, {
      load: loadCircleChatFacts,
      apply: applyCircleChat,
      content: circleChatContent,
    }),
    GetCalls: checked(built.GetCalls, {
      load: loadCallListFacts,
      apply: applyContainerOnly,
      content: noReadContent,
    }),
    GetCall: checked(built.GetCall, {
      load: loadCallFacts,
      apply: applyCallText,
      content: noReadContent,
    }),
    ReadCallTranscript: checked(built.ReadCallTranscript, {
      load: loadCallFacts,
      apply: applyCallText,
      content: noReadContent,
    }),
    ReadCallChat: checked(built.ReadCallChat, {
      load: loadCallFacts,
      apply: applyContainerOnly,
      content: noReadContent,
    }),
    SearchMemories: checked(built.SearchMemories, {
      load: loadMemoryReadFacts,
      apply: applyMemories,
      content: memoryContent,
    }),
    ExploreRelations: checked(built.ExploreRelations, {
      load: loadMemoryReadFacts,
      apply: applyMemories,
      content: memoryContent,
    }),
    GetStories: checked(built.GetStories, {
      load: (options) => loadStoryListFacts({ ...options, writingStoryId: storyId }),
      apply: applyStoryList,
      content: storyListContent,
    }),
    ReadStory: checked(built.ReadStory, {
      load: (options) => loadStoryReadFacts({ ...options, writingStoryId: storyId }),
      apply: applyStoryRead,
      content: storyReadContent,
    }),
  };

  yield* Effect.annotateCurrentSpan({
    "stories.write.read_tool_count": Record.size(tools),
    "stories.write.reader_grant": reader.grantCircleId !== undefined,
  });

  return tools;
});
