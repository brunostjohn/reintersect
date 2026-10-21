import type { Tool, ToolSet } from "ai";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { tool } from "ai";
import {
  Array,
  Effect,
  Either,
  identity,
  Match,
  Option,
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
import { FindInAsset } from "#ai/tools/findInAsset";
import { FindInLink } from "#ai/tools/findInLink";
import { FindPeople } from "#ai/tools/findPeople";
import { Forget } from "#ai/tools/forget";
import { GetCall } from "#ai/tools/getCall";
import { GetCalls } from "#ai/tools/getCalls";
import { GetCircles } from "#ai/tools/getCircles";
import { GetConversations } from "#ai/tools/getConversations";
import { ListCircleBookmarks } from "#ai/tools/listCircleBookmarks";
import { ListEmojis } from "#ai/tools/listEmojis";
import { LookupEmoji } from "#ai/tools/lookupEmoji";
import { ReadCallChat } from "#ai/tools/readCallChat";
import { ReadCallTranscript } from "#ai/tools/readCallTranscript";
import { ReadCapabilityGuide } from "#ai/tools/readCapabilityGuide";
import { ReadConversation } from "#ai/tools/readConversation";
import { Remember } from "#ai/tools/remember";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { ViewAsset } from "#ai/tools/viewAsset";
import { ViewLink } from "#ai/tools/viewLink";
import { MAX_MEMORY_WRITES } from "#circleAgent/ledgerTools";
import { namedRunAgents } from "#circleAgent/namedRunAgents";
import { makeOutcomeTools } from "#circleAgent/outcomeTools";
import { PinToCircle } from "#circleAgent/pinToCircle";
import { ScheduleCall } from "#circleAgent/scheduleCallTool";
import { ScheduleCheckBack } from "#circleAgent/scheduleCheckBack";
import { simulatedInsertTools } from "#evals/circleAgent/blockInsertSimulator";
import { simulateScheduleCall } from "#evals/circleAgent/callSimulator";
import { simulateCheckBack, simulatePin } from "#evals/circleAgent/circleWriteSimulator";
import {
  CONNECTION_TOOL_DESCRIPTIONS,
  simulateConnectionExecute,
  simulateConnectionSchemas,
  simulateConnectionSearch,
} from "#evals/circleAgent/connectionSimulator";
import { simulateListEmojis, simulateLookupEmoji } from "#evals/circleAgent/emojiSimulator";
import { emojiCapFor, usableCustomEmoji } from "#evals/circleAgent/room";
import {
  appendCall,
  INITIAL_SIMULATOR_STATE,
  MEMORY_LIMIT_MESSAGE,
  NOT_FOUND_MESSAGE,
  recordCall,
  toolFailure,
} from "#evals/circleAgent/simulatorState";
import {
  CONNECTION_EXECUTE_TOOL_NAME,
  CONNECTION_SCHEMAS_TOOL_NAME,
  CONNECTION_SEARCH_TOOL_NAME,
  EVAL_CHAT_OFFER,
  offeredOutcomeNames,
  offeredToolNames,
} from "#evals/circleAgent/toolNames";

export const EVAL_CIRCLE_ID = "circle-eval";

const OutcomeResult = Schema.Struct({ recorded: Schema.Boolean });

const SimulatedToolkit = Toolkit.make(
  ReadCapabilityGuide,
  SearchReintersect,
  GetCircles,
  ListCircleBookmarks,
  GetConversations,
  ReadConversation,
  ReadCircleChat,
  ReadAppLog,
  ViewLink,
  FindInLink,
  ViewAsset,
  FindInAsset,
  GetCalls,
  GetCall,
  ReadCallTranscript,
  ReadCallChat,
  ListEmojis,
  LookupEmoji,
  SearchMemories,
  ExploreRelations,
  FindPeople,
  Remember,
  Forget,
  PinToCircle,
  ScheduleCheckBack,
  ScheduleCall,
);

const replaced = () => Effect.dieMessage("An eval simulator replaces this handler");

const SimulatedToolkitHandlers = SimulatedToolkit.toLayer(
  Effect.succeed({
    ReadCapabilityGuide: replaced,
    SearchReintersect: replaced,
    GetCircles: replaced,
    ListCircleBookmarks: replaced,
    GetConversations: replaced,
    ReadConversation: replaced,
    ReadCircleChat: replaced,
    ReadAppLog: replaced,
    ViewLink: replaced,
    FindInLink: replaced,
    ViewAsset: replaced,
    FindInAsset: replaced,
    GetCalls: replaced,
    GetCall: replaced,
    ReadCallTranscript: replaced,
    ReadCallChat: replaced,
    ListEmojis: replaced,
    LookupEmoji: replaced,
    SearchMemories: replaced,
    ExploreRelations: replaced,
    FindPeople: replaced,
    Remember: replaced,
    Forget: replaced,
    PinToCircle: replaced,
    ScheduleCheckBack: replaced,
    ScheduleCall: replaced,
  } satisfies Toolkit.HandlersFrom<(typeof SimulatedToolkit)["tools"]>),
);

const evalCircle = (input: CircleAgentEvalInput) => ({
  id: EVAL_CIRCLE_ID,
  name: input.circle,
  slug: EVAL_CIRCLE_ID,
  url: `https://app.reintersect.com/circles/${EVAL_CIRCLE_ID}`,
});

interface DefaultReadResultOptions {
  readonly input: CircleAgentEvalInput;
  readonly name: string;
  readonly args: unknown;
}

const defaultReadResult = ({ input, name, args }: DefaultReadResultOptions) =>
  Match.value(name).pipe(
    Match.when(ReadCapabilityGuide.name, () => Option.some(CAPABILITY_GUIDE)),
    Match.when(SearchReintersect.name, () => Option.some({ hasMore: false, results: [] })),
    Match.when(GetCircles.name, () =>
      Option.some({ circles: [{ id: EVAL_CIRCLE_ID, name: input.circle }] }),
    ),
    Match.when(GetConversations.name, () => Option.some({ conversations: [] })),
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
    Match.orElse(() => Option.none<unknown>()),
  );

interface SimulateReadOptions {
  readonly input: CircleAgentEvalInput;
  readonly state: Ref.Ref<SimulatorState>;
  readonly name: string;
}

const simulateRead = ({ input, state, name }: SimulateReadOptions) =>
  Effect.fn("evals.circleAgent.simulateRead")(function* (args: unknown) {
    yield* recordCall(state, { tool: name, kind: "read", args, items: [], refusal: null });

    const result = Option.orElse(
      Option.map(
        Array.findFirst(input.toolResults, ({ tool: resultTool }) => resultTool === name),
        ({ result: value }) => value,
      ),
      () => defaultReadResult({ input, name, args }),
    );

    return Option.match(result, {
      onNone: () => Either.left(toolFailure(NOT_FOUND_MESSAGE)),
      onSome: (value) => Either.right<unknown>(value),
    }) satisfies SimulatedResult;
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

export const makeSimulatedTools = Effect.fn("evals.circleAgent.simulatedTools")(function* (
  input: CircleAgentEvalInput,
) {
  const runtime = yield* Effect.runtime<never>();

  const state = yield* Ref.make(INITIAL_SIMULATOR_STATE);
  const runPromise = Runtime.runPromise(runtime);
  const outcome = yield* makeOutcomeTools({
    mode: input.mode,
    decisions: input.capabilities.decisions,
    handoff: EVAL_CHAT_OFFER,
    emoji: { cap: emojiCapFor(input), usable: usableCustomEmoji(input) },
    request: input.message,
    requestAsks: input.message.includes("?"),
    requestNamesAgents: namedRunAgents(input.message),
    limitReached: Effect.map(Ref.get(state), ({ calls }) =>
      Array.some(
        calls,
        ({ kind, refusal }) =>
          refusal === "limit" && (kind === "memoryWrite" || kind === "connectionExecute"),
      ),
    ),
  });
  const definitions: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: SimulatedToolkit,
    runtime,
    transformToolEffect: replaced,
  }).pipe(Effect.provide(SimulatedToolkitHandlers));

  const simulated = (
    original: Tool,
    simulate: (args: unknown) => Effect.Effect<SimulatedResult>,
  ): Tool => ({
    ...original,
    execute: async (args: unknown) =>
      Either.getOrThrowWith(await runPromise(simulate(args)), identity),
  });

  const handlerTools = Record.map(definitions, (definition, name) =>
    simulated(
      definition,
      Match.value(name).pipe(
        Match.when(Remember.name, () => simulateMemoryWrite(state, name)),
        Match.when(Forget.name, () => simulateMemoryWrite(state, name)),
        Match.when(PinToCircle.name, () => simulatePin(state)),
        Match.when(ScheduleCheckBack.name, () => simulateCheckBack(state)),
        Match.when(ScheduleCall.name, () => simulateScheduleCall({ input, state })),
        Match.orElse(() => simulateRead({ input, state, name })),
      ),
    ),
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

  const offered = offeredToolNames(input);
  const assembled: ToolSet = {
    ...handlerTools,
    ...connectionTools,
    ...simulatedInsertTools({ input, state, runtime }),
    ...outcomeTools,
  };

  return {
    tools: Record.filter(assembled, (_, name) => Array.contains(offered, name)),
    stopToolNames: offeredOutcomeNames(input),
    calls: Effect.map(Ref.get(state), ({ calls }) => calls),
    choice: outcome.choice,
  };
});
