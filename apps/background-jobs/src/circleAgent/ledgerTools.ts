import type { PrismaService } from "@reintersect/database";
import type { ConnectedToolsSearchActor } from "@reintersect/effect/services";
import type { Tool, ToolSet } from "ai";
import type {
  AgentActionStore,
  ClassifiedConnectionItem,
  FinishedActionOutcome,
  LedgerMemoryKind,
  LedgerTaintGate,
  SlowCallHandoff,
  SlowConnectionItem,
} from "./ledgerTypes";
import type { CommittedStartedActionId } from "./turnTypes";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { ConnectedToolExecuteCatalog, isWriteItem } from "@reintersect/effect/services";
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
import { ExecuteConnectorToolsInput } from "#ai/connectedTools/toolsSchemas";
import {
  connectionOutcomes,
  failedOutcome,
  forgottenMemoryId,
  memoryFailureCategory,
  memoryResultOutcome,
  toolkitOfSlug,
} from "./actionClassification";
import { insertLedgerCall, isIntegrationInsertTool } from "./integrationBlocks";
import {
  CONNECTION_TIMEOUT_MESSAGE,
  CONTINUED_IN_RUN_MESSAGE,
  CONTINUING_IN_RUN_MESSAGE,
  connectionLimitMessage,
  MAX_CONNECTION_WRITES,
  MAX_MEMORY_WRITES,
  MEMORY_LIMIT_MESSAGE,
  MEMORY_TIMEOUT_MESSAGE,
  UNREADABLE_REQUEST_MESSAGE,
} from "./ledgerLimits";
import {
  executeTool,
  gateLedgerCall,
  type LedgerCall,
  type RunToolOptions,
  runTool,
  type ToolExecuteOptions,
  type ToolExecuteParams,
  toolExecutionFailure,
} from "./ledgerRun";
import { slowConnectionItems } from "./slowCalls";

export {
  CONNECTION_LIMIT_MESSAGE,
  MAX_CONNECTION_WRITES,
  MAX_MEMORY_WRITES,
  MEMORY_LIMIT_MESSAGE,
} from "./ledgerLimits";
export { TOOL_TIMEOUT, toolExecutionFailure } from "./ledgerRun";

const MEMORY_KINDS: ReadonlyArray<string> = ["remember", "forget"];

export const CONNECTION_EXECUTE_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL;

interface MemoryCallOptions extends RunToolOptions {
  readonly kind: LedgerMemoryKind;
}

export interface WithActionLedgerOptions<T extends ToolSet> {
  readonly turnId: string;
  readonly actor: ConnectedToolsSearchActor;
  readonly tools: T;
  readonly connectionWriteLimit?: number;
  readonly onLimitReached: Effect.Effect<void>;
  readonly onSlowCall: SlowCallHandoff;
  readonly store: AgentActionStore;
  readonly taint?: LedgerTaintGate;
}

const connectionRejection = (message: string) => ({
  data: null,
  error: message,
  successful: false,
  logId: null,
});

export const withActionLedger = Effect.fn("circleAgent.withActionLedger")(function* <
  T extends ToolSet,
>({
  turnId,
  actor,
  tools,
  connectionWriteLimit = MAX_CONNECTION_WRITES,
  onLimitReached,
  onSlowCall,
  store,
  taint,
}: WithActionLedgerOptions<T>) {
  const runtime = yield* Effect.runtime<PrismaService>();
  const catalog = yield* ConnectedToolExecuteCatalog;

  const { listActions, recordActionStarted, recordActionFinished } = store;

  const finishAction = (
    actionId: CommittedStartedActionId,
    outcome: Option.Option<FinishedActionOutcome>,
  ) =>
    Option.match(outcome, {
      onNone: () => Effect.void,
      onSome: (finished) => recordActionFinished({ actionId, ...finished }),
    });

  const admission = yield* Effect.makeSemaphore(1);
  const continuing = yield* Ref.make(false);

  const runPromise = Runtime.runPromise(runtime);
  const toolSet: ToolSet = tools;
  const taintedNames = taint?.toolNames ?? [];
  const taintRefusal = Option.match(Option.fromNullable(taint), {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: ({ refusal }) => refusal,
  });

  const logUnfinished = Effect.catchAll((cause: unknown) =>
    Effect.logWarning("Could not finish a circle agent ledger action", { turnId, cause }),
  );

  const classifyItem = (toolSlug: string) =>
    catalog.resolve(toolSlug, actor).pipe(
      Effect.map(isWriteItem),
      Effect.catchTags({
        ConnectedToolNotFoundError: () => Effect.succeed(actor.readOnly === true),
        ConnectedToolCatalogUnavailableError: () => Effect.succeed(true),
      }),
      Effect.map(
        (write): ClassifiedConnectionItem => ({
          toolSlug,
          toolkit: toolkitOfSlug(toolSlug),
          effect: write ? "write" : "read",
        }),
      ),
    );

  const admitConnectionItems = (items: ReadonlyArray<ClassifiedConnectionItem>) =>
    admission.withPermits(1)(
      Effect.gen(function* () {
        const actions = yield* listActions(turnId);
        const takenWrites = Array.filter(
          actions,
          ({ kind, effect }) => kind === "connection" && effect === "write",
        ).length;
        const requestedWrites = Array.filter(items, ({ effect }) => effect === "write").length;

        if (takenWrites + requestedWrites > connectionWriteLimit) return Option.none();

        const started = yield* Effect.forEach(items, (item) =>
          recordActionStarted({
            turnId,
            kind: "connection",
            effect: item.effect,
            toolkit: item.toolkit,
            toolName: item.toolSlug,
          }).pipe(Effect.map((actionId) => ({ ...item, actionId }))),
        );

        return Option.some(started);
      }),
    );

  const admitMemoryWrite = (kind: LedgerMemoryKind) =>
    admission.withPermits(1)(
      Effect.gen(function* () {
        const actions = yield* listActions(turnId);
        const takenWrites = Array.filter(actions, (action) =>
          Array.contains(MEMORY_KINDS, action.kind),
        ).length;

        if (takenWrites + 1 > MAX_MEMORY_WRITES) return Option.none();

        const actionId = yield* recordActionStarted({
          turnId,
          kind,
          effect: "write",
          toolkit: null,
          toolName: kind === "remember" ? "Remember" : "Forget",
        });

        return Option.some(actionId);
      }),
    );

  const continueInRun = Effect.fn("circleAgent.ledger.continueInRun")(function* (
    items: ReadonlyArray<SlowConnectionItem>,
  ) {
    const tainted = Option.isSome(yield* taintRefusal);
    const handedOff = yield* Effect.if(tainted, {
      onTrue: () => Effect.succeed(false),
      onFalse: () => onSlowCall(items),
    });

    yield* Effect.when(Ref.set(continuing, true), () => handedOff);
    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turnId,
      "circle_agent.slow_call_items": items.length,
      "circle_agent.slow_call_handed_off": handedOff,
    });

    return Either.right<unknown>(
      connectionRejection(handedOff ? CONTINUING_IN_RUN_MESSAGE : CONNECTION_TIMEOUT_MESSAGE),
    );
  });

  const runConnectionCall = Effect.fn("circleAgent.ledger.connectionCall")(function* (
    call: RunToolOptions,
  ) {
    const continued = yield* Ref.get(continuing);

    if (continued) return Either.right<unknown>(connectionRejection(CONTINUED_IN_RUN_MESSAGE));

    const decoded = Schema.decodeUnknownOption(ExecuteConnectorToolsInput)(call.params);

    if (Option.isNone(decoded)) {
      return Either.right<unknown>(connectionRejection(UNREADABLE_REQUEST_MESSAGE));
    }

    const items = yield* Effect.forEach(
      decoded.value.tools,
      ({ tool_slug }) => classifyItem(tool_slug),
      { concurrency: "unbounded" },
    );
    const refusal = yield* Effect.if(
      Array.some(items, ({ effect }) => effect === "write"),
      { onTrue: () => taintRefusal, onFalse: () => Effect.succeed(Option.none<string>()) },
    );

    if (Option.isSome(refusal)) return Either.left(toolExecutionFailure(refusal.value));

    const admitted = yield* admitConnectionItems(items);

    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turnId,
      "circle_agent.connection_items": items.length,
      "circle_agent.admitted": Option.isSome(admitted),
    });

    if (Option.isNone(admitted)) {
      yield* Effect.when(onLimitReached, () => connectionWriteLimit > 0);

      return Either.right<unknown>(
        connectionRejection(connectionLimitMessage(connectionWriteLimit)),
      );
    }

    const outcome = yield* runTool(call);

    yield* Effect.forEach(
      connectionOutcomes(admitted.value, outcome),
      ({ item, outcome: finished }) => finishAction(item.actionId, finished),
      { discard: true },
    ).pipe(logUnfinished);

    return yield* Either.match(outcome, {
      onRight: (result) => Effect.succeed(Either.right<unknown>(result)),
      onLeft: (error) =>
        Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () =>
              continueInRun(slowConnectionItems(decoded.value.tools, admitted.value)),
            LedgerToolCallError: ({ cause }) => Effect.succeed(Either.left(cause)),
          }),
        ),
    });
  });

  const runMemoryCall = Effect.fn("circleAgent.ledger.memoryCall")(function* ({
    kind,
    ...call
  }: MemoryCallOptions) {
    const admitted = yield* admitMemoryWrite(kind);

    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turnId,
      "circle_agent.memory_kind": kind,
      "circle_agent.admitted": Option.isSome(admitted),
    });

    if (Option.isNone(admitted)) {
      yield* onLimitReached;

      return Either.left(toolExecutionFailure(MEMORY_LIMIT_MESSAGE));
    }

    const outcome = yield* runTool(call);
    const forgottenId = forgottenMemoryId(kind, call.params);
    const finished = Either.match(outcome, {
      onRight: (result) => Option.some(memoryResultOutcome(result)),
      onLeft: (error) =>
        Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () => Option.none<FinishedActionOutcome>(),
            LedgerToolCallError: ({ cause }) =>
              Option.some<FinishedActionOutcome>(failedOutcome(memoryFailureCategory(cause))),
          }),
        ),
    }).pipe(
      Option.map((finishedOutcome) => ({
        ...finishedOutcome,
        targetRef: Option.orElse(forgottenId, () => finishedOutcome.targetRef),
      })),
    );

    yield* finishAction(admitted.value, finished).pipe(logUnfinished);

    return Either.match(outcome, {
      onRight: (result) => Either.right<unknown>(result),
      onLeft: (error) =>
        Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () => Either.left(toolExecutionFailure(MEMORY_TIMEOUT_MESSAGE)),
            LedgerToolCallError: ({ cause }) => Either.left(cause),
          }),
        ),
    });
  });

  const wrapTool = (original: Tool, ledgerCall: LedgerCall): Tool =>
    Option.match(Option.fromNullable(original.execute), {
      onNone: () => original,
      onSome: (execute) => ({
        ...original,
        execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) =>
          Either.getOrThrowWith(
            await runPromise(ledgerCall({ execute: execute.bind(original), params, options }), {
              signal: options.abortSignal,
            }),
            identity,
          ),
      }),
    });

  const ledgerCalls: Record.ReadonlyRecord<string, LedgerCall> = {
    [CONNECTION_EXECUTE_TOOL_NAME]: runConnectionCall,
    Remember: (call) => runMemoryCall({ ...call, kind: "remember" }),
    Forget: (call) => runMemoryCall({ ...call, kind: "forget" }),
  };

  const ledgerCallFor = (name: string) =>
    isIntegrationInsertTool(name)
      ? Option.some<LedgerCall>(
          insertLedgerCall({
            turnId,
            toolName: name,
            admit: admitConnectionItems,
            onLimitReached,
            recordActionFinished,
          }),
        )
      : Record.get(ledgerCalls, name);

  const wrapped = Record.filterMap(toolSet, (tool, name) => {
    const tainted = Array.contains(taintedNames, name);
    const ledgerCall = Option.orElse(ledgerCallFor(name), () =>
      tainted ? Option.some(executeTool) : Option.none(),
    );

    return Option.map(ledgerCall, (call) =>
      wrapTool(tool, tainted ? gateLedgerCall({ refusal: taintRefusal, ledgerCall: call }) : call),
    );
  });

  return { ...tools, ...wrapped };
});
