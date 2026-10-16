import type {
  HarnessActivityContext,
  HarnessActivityRecorder,
  HarnessActivityRecorderOptions,
  HarnessMonitorCalls,
  HarnessTasks,
  HarnessToolCall,
  HarnessToolResult,
  HarnessTurnWait,
  ReadTaskOutputSlice,
  ReconcileHarnessTasksOptions,
} from "./types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Duration, Effect, Fiber, HashMap, HashSet, Option, Ref, Schema } from "effect";
import { bestEffort, flushTasks, pollTaskOutputs, readTaskOutput } from "./harnessActivityFlush";
import { handleHarnessTaskEvent, noteToolCall } from "./harnessActivityHandlers";
import { noteForegroundCommandResult } from "./harnessForegroundCommand";
import { noteSentMessageResult } from "./harnessSendMessage";
import { flushSubagentTranscripts, sealSubagentTranscripts } from "./harnessSubagentTranscript";
import { HarnessTaskEvent } from "./harnessTaskEvents";
import { hasUnreadOutput } from "./harnessTaskOutput";
import { endHarnessTask, settleRunningHarnessTasks } from "./harnessTaskRows";
import { endInterruptedHarnessWait, IDLE_TURN_WAIT } from "./harnessTurnWait";

const FLUSH_INTERVAL = Duration.millis(500);

const OUTPUT_POLL_INTERVAL = Duration.seconds(2);

const OUTPUT_READ_TIMEOUT = Duration.seconds(10);

const readFinalOutputs = (context: HarnessActivityContext) =>
  Effect.gen(function* () {
    const tasks = yield* Ref.get(context.tasks);
    const unfinished = HashMap.filter(
      tasks,
      (task) => Option.isNone(task.end) && hasUnreadOutput(task.output),
    );

    yield* Effect.forEach(
      HashMap.keys(unfinished),
      (toolCallId) =>
        readTaskOutput(context, { toolCallId, final: true }).pipe(
          context.outputLock.withPermits(1),
        ),
      { discard: true },
    );
  });

const persistEnds = (context: HarnessActivityContext) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;

    const tasks = yield* Ref.get(context.tasks);
    const unpersisted = HashMap.filterMap(tasks, (task) =>
      Option.map(
        Option.filter(task.end, ({ persisted }) => !persisted),
        (end) => ({ rowId: task.rowId, ...end }),
      ),
    );

    yield* Effect.forEach(
      HashMap.values(unpersisted),
      ({ rowId, state, finishedAt }) =>
        endHarnessTask({
          rowId,
          state,
          finishedAt,
          summary: Option.none(),
          activity: Option.none(),
        }).pipe(bestEffort("Failed to finish a harness task", { conversationId, taskId: rowId })),
      { discard: true },
    );
  });

export const makeHarnessActivityRecorder = <E>(options: HarnessActivityRecorderOptions<E>) =>
  Effect.gen(function* () {
    const tasks = yield* Ref.make<HarnessTasks>(HashMap.empty());
    const monitorCalls = yield* Ref.make<HarnessMonitorCalls>(HashMap.empty());
    const agentLookups = yield* Ref.make(HashSet.empty<string>());
    const wait = yield* Ref.make<HarnessTurnWait>(IDLE_TURN_WAIT);
    const flushLock = yield* Effect.makeSemaphore(1);
    const outputLock = yield* Effect.makeSemaphore(1);

    const { conversationId } = options;
    const readOutputSlice: ReadTaskOutputSlice = (path, fromByte) =>
      options.readSandboxFile(path, fromByte).pipe(
        Effect.timeout(OUTPUT_READ_TIMEOUT),
        Effect.tapError((error) =>
          Effect.logDebug("Could not read harness task output yet", {
            cause: error,
            conversationId,
          }),
        ),
        Effect.option,
      );
    const context: HarnessActivityContext = {
      options,
      readOutputSlice,
      tasks,
      monitorCalls,
      agentLookups,
      wait,
      flushLock,
      outputLock,
    };
    const flusher = yield* flushTasks(context, { force: false }).pipe(
      Effect.zipRight(flushSubagentTranscripts(context)),
      logAndIgnoreFailure({
        label: "Failed to flush harness activity",
        context: { conversationId },
      }),
      Effect.delay(FLUSH_INTERVAL),
      Effect.forever,
      Effect.forkScoped,
    );
    const poller = yield* pollTaskOutputs(context).pipe(
      Effect.delay(OUTPUT_POLL_INTERVAL),
      Effect.forever,
      Effect.forkScoped,
    );

    const onRaw = (rawValue: unknown) =>
      Effect.transposeMapOption(Schema.decodeUnknownOption(HarnessTaskEvent)(rawValue), (event) =>
        handleHarnessTaskEvent(context, event),
      ).pipe(
        logAndIgnoreFailure({
          label: "Failed to record harness activity",
          context: { conversationId },
        }),
      );

    const onToolCall = (call: HarnessToolCall) =>
      noteToolCall(context, call).pipe(
        logAndIgnoreFailure({
          label: "Failed to record a harness tool call",
          context: { conversationId },
        }),
      );

    const onToolResult = (result: HarnessToolResult) =>
      noteSentMessageResult(context, result).pipe(
        Effect.zipRight(noteForegroundCommandResult(context, result)),
        logAndIgnoreFailure({
          label: "Failed to record a harness tool result",
          context: { conversationId },
        }),
      );

    const reconcile = Effect.fn("harness.activity.reconcile")(
      function* ({ sandboxAlive }: ReconcileHarnessTasksOptions) {
        yield* Effect.annotateCurrentSpan({
          "conversation.id": conversationId,
          "harness.sandbox.alive": sandboxAlive,
        });

        yield* Fiber.interrupt(poller).pipe(outputLock.withPermits(1));
        yield* Fiber.interrupt(flusher).pipe(flushLock.withPermits(1));
        yield* readFinalOutputs(context).pipe(Effect.when(() => sandboxAlive));
        yield* flushTasks(context, { force: true });
        yield* sealSubagentTranscripts(context);
        yield* persistEnds(context);
        yield* settleRunningHarnessTasks({
          conversationId,
          state: sandboxAlive ? "Cancelled" : "Lost",
        }).pipe(bestEffort("Failed to settle running harness tasks", { conversationId }));
        yield* endInterruptedHarnessWait(context);
      },
      logAndIgnoreFailure({
        label: "Failed to reconcile harness activity",
        context: { conversationId },
      }),
    );

    return { onRaw, onToolCall, onToolResult, reconcile } satisfies HarnessActivityRecorder;
  });
