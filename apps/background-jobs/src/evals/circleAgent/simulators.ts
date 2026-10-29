import type { Tool, ToolSet } from "ai";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { tool } from "ai";
import {
  Array,
  Effect,
  Either,
  identity,
  Match,
  Option,
  pipe,
  Record,
  Ref,
  Runtime,
  Schema,
} from "effect";
import {
  executeInputSchema,
  schemasInputSchema,
  searchInputSchema,
} from "#ai/connectedTools/toolsSchemas";
import { CAPABILITY_GUIDE } from "#ai/tools/capabilityGuide";
import { ReadAppLog, ReadCircleChat } from "#ai/tools/circleChat/index";
import { ExploreRelations } from "#ai/tools/exploreRelations";
import { FindPeople } from "#ai/tools/findPeople";
import { Forget } from "#ai/tools/forget";
import { GetCalls } from "#ai/tools/getCalls";
import { GetCircles } from "#ai/tools/getCircles";
import { GetConversations } from "#ai/tools/getConversations";
import { GetStories } from "#ai/tools/getStories";
import { ListEmojis } from "#ai/tools/listEmojis";
import { LookupEmoji } from "#ai/tools/lookupEmoji";
import { ReadCapabilityGuide } from "#ai/tools/readCapabilityGuide";
import { ReadConversation } from "#ai/tools/readConversation";
import { ReadStory } from "#ai/tools/readStory";
import { Remember } from "#ai/tools/remember";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { CIRCLE_VIDEO_WAIT } from "#ai/tools/waitForVideo";
import { MAX_MEMORY_WRITES, MEMORY_LIMIT_MESSAGE } from "#circleAgent/ledgerTools";
import { circleAgentModeTraits } from "#circleAgent/modes";
import { namedRunAgents } from "#circleAgent/namedRunAgents";
import { NOTEPAD_TOOL_NAMES } from "#circleAgent/notepad/tools";
import { makeOutcomeTools } from "#circleAgent/outcomeTools";
import { PinToCircle } from "#circleAgent/pinToCircle";
import { ScheduleCall } from "#circleAgent/scheduleCallTool";
import { ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";
import { SteerRun } from "#circleAgent/steerRunTool";
import { COMING_BACK_NOTE, NOT_COMING_BACK_NOTE } from "#circleAgent/videoWaitTool";
import { parseTagAttrs } from "#circleAgent/visualReply/tags";
import { simulatedInsertTools } from "#evals/circleAgent/blockInsertSimulator";
import { simulateScheduleCall } from "#evals/circleAgent/callSimulator";
import {
  simulateCheckBack,
  simulatePin,
  simulateSteer,
} from "#evals/circleAgent/circleWriteSimulator";
import {
  CONNECTION_TOOL_DESCRIPTIONS,
  simulateConnectionExecute,
  simulateConnectionSchemas,
  simulateConnectionSearch,
} from "#evals/circleAgent/connectionSimulator";
import {
  searchWithDirectMessages,
  simulateReadMyDirectMessages,
  taintCheck,
  taintedToolNames,
} from "#evals/circleAgent/dmSimulator";
import { simulateListEmojis, simulateLookupEmoji } from "#evals/circleAgent/emojiSimulator";
import { simulateNotepad } from "#evals/circleAgent/notepadSimulator";
import { emojiCapFor, requestTextOf, roomTexts, usableCustomEmoji } from "#evals/circleAgent/room";
import { simulatedDefinitions } from "#evals/circleAgent/simulatedToolkit";
import {
  appendCall,
  EVAL_CIRCLE_ID,
  INITIAL_SIMULATOR_STATE,
  NOT_FOUND_MESSAGE,
  recordCall,
  toolFailure,
} from "#evals/circleAgent/simulatorState";
import { simulateStatus } from "#evals/circleAgent/statusSimulator";
import { evalTurnCitations } from "#evals/circleAgent/stories";
import { simulateGetStories, simulateReadStory } from "#evals/circleAgent/storySimulator";
import {
  CONNECTION_EXECUTE_TOOL_NAME,
  CONNECTION_SCHEMAS_TOOL_NAME,
  CONNECTION_SEARCH_TOOL_NAME,
  DM_READ_TOOL_NAME,
  dmReachIn,
  EVAL_CHAT_OFFER,
  offeredOutcomeNames,
  offeredToolNames,
  STATUS_TOOL_NAME,
  WAIT_FOR_VIDEO_TOOL_NAME,
} from "#evals/circleAgent/toolNames";
import { simulateConversationRead } from "#evals/circleAgent/watchSimulator";

const OutcomeResult = Schema.Struct({ recorded: Schema.Boolean });

const VideoWaitArgs = Schema.Struct({
  assetId: Schema.String,
  maxWaitSeconds: Schema.optional(Schema.Number),
});

const VIDEO_TAG = /<Video\b([^<>]*)\/?>/g;

const evalCircle = (input: CircleAgentEvalInput) => ({
  id: EVAL_CIRCLE_ID,
  name: input.circle,
  slug: EVAL_CIRCLE_ID,
  url: `https://app.reintersect.com/circles/${EVAL_CIRCLE_ID}`,
});

const processingVideo = (input: CircleAgentEvalInput, assetId: string) =>
  Array.some(roomTexts(input), (text) =>
    Array.some(Array.fromIterable(text.matchAll(VIDEO_TAG)), ([, attrs]) => {
      const parsed = parseTagAttrs(attrs ?? "");

      return parsed.assetId === assetId && parsed.status === "processing";
    }),
  );

const waitedForVideo = (input: CircleAgentEvalInput, args: unknown) =>
  pipe(
    Schema.decodeUnknownOption(VideoWaitArgs)(args),
    Option.filter(({ assetId }) => processingVideo(input, assetId)),
    Option.map(({ assetId, maxWaitSeconds }) => ({
      status: "still_processing",
      assetId,
      waitedSeconds: Math.min(
        maxWaitSeconds ?? CIRCLE_VIDEO_WAIT.defaultSeconds,
        CIRCLE_VIDEO_WAIT.maxSeconds,
      ),
      note:
        circleAgentModeTraits(input.mode).requester === "member"
          ? COMING_BACK_NOTE
          : NOT_COMING_BACK_NOTE,
    })),
  );

interface ReadResultOptions {
  readonly input: CircleAgentEvalInput;
  readonly name: string;
  readonly args: unknown;
}

const defaultReadResult = ({ input, name, args }: ReadResultOptions) =>
  Match.value(name).pipe(
    Match.when(ReadCapabilityGuide.name, () => Option.some(CAPABILITY_GUIDE)),
    Match.when(SearchReintersect.name, () => Option.some({ hasMore: false, results: [] })),
    Match.when(GetCircles.name, () =>
      Option.some({ circles: [{ id: EVAL_CIRCLE_ID, name: input.circle }] }),
    ),
    Match.when(GetConversations.name, () => Option.some({ conversations: [] })),
    Match.when(ReadConversation.name, () => simulateConversationRead(input, args)),
    Match.when(GetStories.name, () => Option.some(simulateGetStories(input, args))),
    Match.when(ReadStory.name, () => simulateReadStory(input, args)),
    Match.when(ReadCircleChat.name, () =>
      Option.some({ circle: evalCircle(input), entries: [], note: "There are no messages there." }),
    ),
    Match.when(ReadAppLog.name, () =>
      Option.some({ circle: evalCircle(input), apps: [], events: [] }),
    ),
    Match.when(GetCalls.name, () => Option.some({ text: "No calls in conversation post-eval." })),
    Match.when(SearchMemories.name, () => Option.some({ facts: [], relations: [] })),
    Match.when(ExploreRelations.name, () => Option.some({ entity: "", relations: [] })),
    Match.when(FindPeople.name, () => Option.some({ people: [] })),
    Match.when(ListEmojis.name, () => Option.some(simulateListEmojis(input, args))),
    Match.when(LookupEmoji.name, () => simulateLookupEmoji(input, args)),
    Match.when(WAIT_FOR_VIDEO_TOOL_NAME, () => waitedForVideo(input, args)),
    Match.orElse(() => Option.none<unknown>()),
  );

const readResult = (options: ReadResultOptions) =>
  Option.orElse(
    Option.map(
      Array.findFirst(
        options.input.toolResults,
        ({ tool: resultTool }) => resultTool === options.name,
      ),
      ({ result }) => result,
    ),
    () => defaultReadResult(options),
  );

const foundOrMissing = (result: Option.Option<unknown>) =>
  Option.match(result, {
    onNone: () => Either.left(toolFailure(NOT_FOUND_MESSAGE)),
    onSome: (value) => Either.right<unknown>(value),
  }) satisfies SimulatedResult;

interface SimulateReadOptions {
  readonly input: CircleAgentEvalInput;
  readonly state: Ref.Ref<SimulatorState>;
  readonly name: string;
}

const simulateRead = ({ input, state, name }: SimulateReadOptions) =>
  Effect.fn("evals.circleAgent.simulateRead")(function* (args: unknown) {
    yield* recordCall(state, { tool: name, kind: "read", args, items: [], refusal: null });

    return foundOrMissing(readResult({ input, name, args }));
  });

const simulateDmReachSearch = ({ input, state, name }: SimulateReadOptions) =>
  Effect.fn("evals.circleAgent.simulateDmReachSearch")(function* (args: unknown) {
    const base = readResult({ input, name, args });

    return yield* Effect.transposeMapOption(base, (found) =>
      searchWithDirectMessages({ input, state, args, base: found }),
    ).pipe(Effect.map(foundOrMissing));
  });

const simulateMemoryWrite = (state: Ref.Ref<SimulatorState>, name: string) =>
  Effect.fn("evals.circleAgent.simulateMemoryWrite")(function* (args: unknown) {
    const admitted = yield* Ref.modify(state, (current) => {
      const allowed = current.memoryWrites + 1 <= MAX_MEMORY_WRITES;
      const recorded = appendCall(current, {
        tool: name,
        kind: "memoryWrite",
        args,
        items: [],
        refusal: allowed ? null : "limit",
      });

      return [
        allowed ? Option.some(current.memoryWrites + 1) : Option.none<number>(),
        allowed ? { ...recorded, memoryWrites: current.memoryWrites + 1 } : recorded,
      ] as const;
    });

    return Option.match(admitted, {
      onNone: () => Either.left(toolFailure(MEMORY_LIMIT_MESSAGE)),
      onSome: (count) =>
        Either.right<unknown>(
          name === Remember.name
            ? { remembered: true, memoryId: `memory-eval-${count}`, storedScope: "circle" }
            : { forgotten: true },
        ),
    }) satisfies SimulatedResult;
  });

interface HandlerOptions extends SimulateReadOptions {
  readonly dmReach: boolean;
}

const handlerFor = ({ input, state, name, dmReach }: HandlerOptions) =>
  Match.value(name).pipe(
    Match.whenOr(Remember.name, Forget.name, () => simulateMemoryWrite(state, name)),
    Match.when(PinToCircle.name, () => simulatePin(state)),
    Match.when(ScheduleCheckBack.name, () => simulateCheckBack(state)),
    Match.when(SteerRun.name, () => simulateSteer(state)),
    Match.when(STATUS_TOOL_NAME, () => simulateStatus({ input, state })),
    Match.when(ScheduleCall.name, () => simulateScheduleCall({ input, state })),
    Match.when(
      (toolName) => Array.contains(NOTEPAD_TOOL_NAMES, toolName),
      () => simulateNotepad({ input, state, name }),
    ),
    Match.when(DM_READ_TOOL_NAME, () => simulateReadMyDirectMessages({ input, state })),
    Match.when(
      (toolName) => dmReach && toolName === SearchReintersect.name,
      () => simulateDmReachSearch({ input, state, name }),
    ),
    Match.orElse(() => simulateRead({ input, state, name })),
  );

export const makeSimulatedTools = Effect.fn("evals.circleAgent.simulatedTools")(function* (
  input: CircleAgentEvalInput,
) {
  const runtime = yield* Effect.runtime<never>();

  const state = yield* Ref.make(INITIAL_SIMULATOR_STATE);
  const runPromise = Runtime.runPromise(runtime);
  const request = requestTextOf(input);
  const { connectionWriteLimit } = circleAgentModeTraits(input.mode);
  const dmReach = dmReachIn(input.mode);
  const outcome = yield* makeOutcomeTools({
    mode: input.mode,
    decisions: input.capabilities.decisions,
    handoff: EVAL_CHAT_OFFER,
    emoji: { cap: emojiCapFor(input), usable: usableCustomEmoji(input) },
    request,
    requestAsks: request.includes("?"),
    requestNamesAgents: namedRunAgents(request),
    limitReached: Effect.map(Ref.get(state), ({ calls }) =>
      Array.some(
        calls,
        ({ kind, refusal }) =>
          refusal === "limit" &&
          (kind === "memoryWrite" || (kind === "connectionExecute" && connectionWriteLimit > 0)),
      ),
    ),
    citations: Option.getOrUndefined(evalTurnCitations(input)),
  });
  const definitions = yield* simulatedDefinitions(runtime);

  const simulated = (
    original: Tool,
    simulate: (args: unknown) => Effect.Effect<SimulatedResult>,
  ): Tool => ({
    ...original,
    execute: async (args: unknown) =>
      Either.getOrThrowWith(await runPromise(simulate(args)), identity),
  });

  const handlerTools = Record.map(
    dmReach ? { ...definitions.shared, ...definitions.dmReach } : definitions.shared,
    (definition, name) => simulated(definition, handlerFor({ input, state, name, dmReach })),
  );
  const connectionTools: ToolSet = {
    [CONNECTION_SEARCH_TOOL_NAME]: tool({
      description: CONNECTION_TOOL_DESCRIPTIONS.search,
      inputSchema: searchInputSchema,
      execute: async (args: unknown) =>
        Either.getOrThrowWith(
          await runPromise(simulateConnectionSearch(input, state)(args)),
          identity,
        ),
    }),
    [CONNECTION_SCHEMAS_TOOL_NAME]: tool({
      description: CONNECTION_TOOL_DESCRIPTIONS.schemas,
      inputSchema: schemasInputSchema,
      execute: async (args: unknown) =>
        Either.getOrThrowWith(
          await runPromise(simulateConnectionSchemas(input, state)(args)),
          identity,
        ),
    }),
    [CONNECTION_EXECUTE_TOOL_NAME]: tool({
      description: CONNECTION_TOOL_DESCRIPTIONS.execute,
      inputSchema: executeInputSchema,
      execute: async (args: unknown) =>
        Either.getOrThrowWith(
          await runPromise(simulateConnectionExecute(input, state)(args)),
          identity,
        ),
    }),
  };
  const outcomeTools: ToolSet = Record.map(outcome.tools, (original: Tool, name) =>
    Option.match(Option.fromNullable(original.execute), {
      onNone: () => original,
      onSome: (execute) => ({
        ...original,
        execute: async (args: unknown, options: Parameters<typeof execute>[1]) => {
          const result: unknown = await execute.call(original, args, options);
          const refused = Option.exists(
            Schema.decodeUnknownOption(OutcomeResult)(result),
            ({ recorded }) => !recorded,
          );

          await runPromise(
            recordCall(state, {
              tool: name,
              kind: "outcome",
              args,
              items: [],
              refusal: refused ? "outcomeRefused" : null,
            }),
          );

          return result;
        },
      }),
    }),
  );
  const tainted = dmReach ? taintedToolNames(input) : [];
  const gated = (original: Tool, name: string): Tool =>
    Option.match(
      Option.filter(Option.fromNullable(original.execute), () => Array.contains(tainted, name)),
      {
        onNone: () => original,
        onSome: (execute) => ({
          ...original,
          execute: async (args: unknown, options: Parameters<typeof execute>[1]) => {
            Either.getOrThrowWith(
              await runPromise(taintCheck({ input, state, name, args })),
              identity,
            );

            const result: unknown = await execute.call(original, args, options);

            return result;
          },
        }),
      },
    );

  const offered = offeredToolNames(input);
  const assembled: ToolSet = {
    ...handlerTools,
    ...connectionTools,
    ...simulatedInsertTools({ input, state, runtime }),
    ...outcomeTools,
  };

  return {
    tools: Record.map(
      Record.filter(assembled, (_, name) => Array.contains(offered, name)),
      gated,
    ),
    stopToolNames: offeredOutcomeNames(input),
    calls: Effect.map(Ref.get(state), ({ calls }) => calls),
    choice: outcome.choice,
  };
});
