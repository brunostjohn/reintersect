import type { PrismaService } from "@reintersect/database";
import type { ConnectedToolsSearchActor } from "@reintersect/effect/services";
import type { Tool, ToolSet } from "ai";
import type {
  AgentActionStore,
  ClassifiedConnectionItem,
  FinishedActionOutcome,
  LedgerMemoryKind,
  SlowCallHandoff,
  SlowConnectionItem,
  StartedConnectionItem,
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
  failedOutcome,
  failureCategoryOf,
  memoryFailureCategory,
  memoryResultOutcome,
  multiExecuteOutcomes,
  toolkitOfSlug,
} from "./actionClassification";
import { insertLedgerCall, isIntegrationInsertTool } from "./integrationBlocks";
import {
  type LedgerCall,
  type RunToolOptions,
  runTool,
  type ToolCallOutcome,
  type ToolExecuteOptions,
  type ToolExecuteParams,
} from "./ledgerRun";
import { slowConnectionItems } from "./slowCalls";

export { TOOL_TIMEOUT } from "./ledgerRun";

export const MAX_CONNECTION_WRITES = 1;

export const MAX_MEMORY_WRITES = 2;

const MEMORY_KINDS: ReadonlyArray<string> = ["remember", "forget"];

export const CONNECTION_EXECUTE_TOOL_NAME = CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL;

const CONNECTION_LIMIT_MESSAGE =
  "You may make one change in connected apps per turn, and this request would go past that, so nothing ran. Start a run for work that needs more than one change.";

const MEMORY_LIMIT_MESSAGE =
  "You may change memory twice per turn, and this turn has already done so, so nothing changed. Start a run for work that needs more memory changes.";

const UNREADABLE_REQUEST_MESSAGE =
  "This connected-app request could not be read, so nothing ran. Send tools as a list of items that each name a tool_slug.";

const CONNECTION_TIMEOUT_MESSAGE =
  "The connected app did not answer within 20 seconds. A change in this request may or may not have gone through, so do not try it again; say the result is unconfirmed.";

const CONTINUING_IN_RUN_MESSAGE =
  "The connected app did not answer within 20 seconds, so this request continues in a run. Do not call it again here. Call StartRun now with an acknowledgement that says you are continuing in a run and a brief that says what the request wants. The run gets this call, and it checks whether a change already went through before it tries the change again.";

const CONTINUED_IN_RUN_MESSAGE =
  "This request already continues in a run, so nothing ran. Call StartRun now.";

const MEMORY_TIMEOUT_MESSAGE =
  "Memory did not answer within 20 seconds. The change may or may not have been saved, so do not try it again; say the result is unconfirmed.";

interface MemoryCallOptions extends RunToolOptions {
  readonly kind: LedgerMemoryKind;
}

export interface WithActionLedgerOptions<T extends ToolSet> {
  readonly turnId: string;
  readonly actor: ConnectedToolsSearchActor;
  readonly tools: T;
  readonly onLimitReached: Effect.Effect<void>;
  readonly onSlowCall: SlowCallHandoff;
  readonly store: AgentActionStore;
}

const connectionRejection = (message: string) => ({
  data: null,
  error: message,
  successful: false,
  logId: null,
});

const ForgetMemoryId = Schema.Struct({
  memoryId: Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(256)),
});

const forgottenMemoryId = (kind: LedgerMemoryKind, params: unknown) =>
  kind === "forget"
    ? Option.map(Schema.decodeUnknownOption(ForgetMemoryId)(params), ({ memoryId }) => memoryId)
    : Option.none();

export const toolExecutionFailure = (message: string) =>
  Object.assign(
    new Error(
      JSON.stringify({ error: { _tag: "ToolExecutionFailedError", guidance: message, message } }),
    ),
    { name: "" },
  );

const unresolvedOutcome = (item: ClassifiedConnectionItem, outcome: FinishedActionOutcome) =>
  item.effect === "write" ? Option.none() : Option.some(outcome);

const connectionOutcomes = (
  started: ReadonlyArray<StartedConnectionItem>,
  outcome: ToolCallOutcome,
) =>
  Either.match(outcome, {
    onRight: (result) =>
      Array.map(multiExecuteOutcomes(result, started), ({ item, outcome: finished }) => ({
        item,
        outcome: Option.orElse(finished, () => unresolvedOutcome(item, failedOutcome("unknown"))),
      })),
    onLeft: (error) =>
      Array.map(started, (item) => ({
        item,
        outcome: Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () => unresolvedOutcome(item, failedOutcome("timeout")),
            LedgerToolCallError: ({ cause }) =>
              Option.some(failedOutcome(failureCategoryOf(cause))),
          }),
        ),
      })),
  });

export const withActionLedger = Effect.fn("circleAgent.withActionLedger")(function* <
  T extends ToolSet,
>({ turnId, actor, tools, onLimitReached, onSlowCall, store }: WithActionLedgerOptions<T>) {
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

  const logUnfinished = Effect.catchAll((cause: unknown) =>
    Effect.logWarning("Could not finish a circle agent ledger action", { turnId, cause }),
  );

  const classifyItem = (toolSlug: string) =>
    catalog.resolve(toolSlug, actor).pipe(
      Effect.map(isWriteItem),
      Effect.catchTags({
        ConnectedToolNotFoundError: () => Effect.succeed(false),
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

        if (takenWrites + requestedWrites > MAX_CONNECTION_WRITES) return Option.none();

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
    const handedOff = yield* onSlowCall(items);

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
    const admitted = yield* admitConnectionItems(items);

    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turnId,
      "circle_agent.connection_items": items.length,
      "circle_agent.admitted": Option.isSome(admitted),
    });

    if (Option.isNone(admitted)) {
      yield* onLimitReached;

      return Either.right<unknown>(connectionRejection(CONNECTION_LIMIT_MESSAGE));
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

  const wrapped = Record.filterMap(ledgerCalls, (ledgerCall, name) =>
    Option.map(Record.get(toolSet, name), (tool) => wrapTool(tool, ledgerCall)),
  );
  const inserts = Record.filterMap(toolSet, (tool, name) =>
    isIntegrationInsertTool(name)
      ? Option.some(
          wrapTool(
            tool,
            insertLedgerCall({
              turnId,
              toolName: name,
              admit: admitConnectionItems,
              onLimitReached,
              recordActionFinished,
            }),
          ),
        )
      : Option.none(),
  );

  return { ...tools, ...wrapped, ...inserts };
});
