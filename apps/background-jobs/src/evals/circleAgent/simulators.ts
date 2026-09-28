import type { Tool, ToolSet } from "ai";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { jsonSchema, tool } from "ai";
import { Array, Effect, Either, identity, Match, Option, Record, Ref, Runtime } from "effect";
import { ExploreRelations } from "#ai/tools/exploreRelations";
import { FindInAsset } from "#ai/tools/findInAsset";
import { FindInLink } from "#ai/tools/findInLink";
import { FindPeople } from "#ai/tools/findPeople";
import { Forget } from "#ai/tools/forget";
import { GetCircles } from "#ai/tools/getCircles";
import { GetConversation } from "#ai/tools/getConversation";
import { GetConversations } from "#ai/tools/getConversations";
import { ListCircleBookmarks } from "#ai/tools/listCircleBookmarks";
import { Remember } from "#ai/tools/remember";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { ViewAsset } from "#ai/tools/viewAsset";
import { ViewLink } from "#ai/tools/viewLink";
import { MAX_MEMORY_WRITES } from "#circleAgent/ledgerTools";
import { makeOutcomeTools } from "#circleAgent/outcomeTools";
import {
  CONNECTION_EXECUTE_DESCRIPTION,
  CONNECTION_EXECUTE_PARAMETERS,
  CONNECTION_SEARCH_DESCRIPTION,
  CONNECTION_SEARCH_PARAMETERS,
  simulateConnectionExecute,
  simulateConnectionSearch,
} from "#evals/circleAgent/connectionSimulator";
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
  CONNECTION_SEARCH_TOOL_NAME,
  offeredOutcomeNames,
  offeredToolNames,
} from "#evals/circleAgent/toolNames";

export const EVAL_CIRCLE_ID = "circle-eval";

const SimulatedToolkit = Toolkit.make(
  SearchReintersect,
  GetCircles,
  ListCircleBookmarks,
  GetConversations,
  GetConversation,
  ViewLink,
  FindInLink,
  ViewAsset,
  FindInAsset,
  SearchMemories,
  ExploreRelations,
  FindPeople,
  Remember,
  Forget,
);

const replaced = () => Effect.dieMessage("An eval simulator replaces this handler");

const SimulatedToolkitHandlers = SimulatedToolkit.toLayer(
  Effect.succeed({
    SearchReintersect: replaced,
    GetCircles: replaced,
    ListCircleBookmarks: replaced,
    GetConversations: replaced,
    GetConversation: replaced,
    ViewLink: replaced,
    FindInLink: replaced,
    ViewAsset: replaced,
    FindInAsset: replaced,
    SearchMemories: replaced,
    ExploreRelations: replaced,
    FindPeople: replaced,
    Remember: replaced,
    Forget: replaced,
  } satisfies Toolkit.HandlersFrom<(typeof SimulatedToolkit)["tools"]>),
);

const defaultReadResult = (input: CircleAgentEvalInput, name: string) =>
  Match.value(name).pipe(
    Match.when(SearchReintersect.name, () => Option.some({ hasMore: false, results: [] })),
    Match.when(GetCircles.name, () =>
      Option.some({ circles: [{ id: EVAL_CIRCLE_ID, name: input.circle }] }),
    ),
    Match.when(GetConversations.name, () => Option.some({ conversations: [] })),
    Match.when(SearchMemories.name, () => Option.some({ facts: [], relations: [] })),
    Match.when(ExploreRelations.name, () => Option.some({ entity: "", relations: [] })),
    Match.when(FindPeople.name, () => Option.some({ people: [] })),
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
      () => defaultReadResult(input, name),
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
      name === Remember.name || name === Forget.name
        ? simulateMemoryWrite(state, name)
        : simulateRead({ input, state, name }),
    ),
  );
  const connectionTools: ToolSet = {
    [CONNECTION_SEARCH_TOOL_NAME]: tool({
      description: CONNECTION_SEARCH_DESCRIPTION,
      inputSchema: jsonSchema(CONNECTION_SEARCH_PARAMETERS),
      execute: async (args: unknown) =>
        Either.getOrThrowWith(
          await runPromise(simulateConnectionSearch(input, state)(args)),
          identity,
        ),
    }),
    [CONNECTION_EXECUTE_TOOL_NAME]: tool({
      description: CONNECTION_EXECUTE_DESCRIPTION,
      inputSchema: jsonSchema(CONNECTION_EXECUTE_PARAMETERS),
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
          await runPromise(
            recordCall(state, { tool: name, kind: "outcome", args, items: [], refusal: null }),
          );

          return execute.call(original, args, options);
        },
      }),
    }),
  );

  const offered = offeredToolNames(input);
  const assembled: ToolSet = { ...handlerTools, ...connectionTools, ...outcomeTools };

  return {
    tools: Record.filter(assembled, (_, name) => Array.contains(offered, name)),
    stopToolNames: offeredOutcomeNames(input),
    calls: Effect.map(Ref.get(state), ({ calls }) => calls),
    choice: outcome.choice,
  };
});
