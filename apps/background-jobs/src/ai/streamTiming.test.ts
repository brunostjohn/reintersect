import type { TextStreamPart, ToolSet } from "ai";
import type { AgentMessageTiming, AgentMessageUsage, AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref, TestClock } from "effect";
import { makeMessageTiming, recordStreamTiming } from "./streamTiming";

const chunk = (type: string, extra?: Record<string, unknown>) =>
  ({ type, ...extra }) as unknown as TextStreamPart<ToolSet>;

const usage = (inputTokens: number, outputTokens: number): AgentMessageUsage => ({
  inputTokens,
  outputTokens,
  totalTokens: inputTokens + outputTokens,
});

const finishStep = (stepUsage: AgentMessageUsage = usage(0, 0)) =>
  chunk("finish-step", { usage: stepUsage });

const assistantMessage = (timing?: AgentMessageTiming, carriedUsage?: AgentMessageUsage) =>
  ({
    id: "assistant-1",
    role: "assistant",
    parts: [],
    metadata: { timing, usage: carriedUsage },
  }) as AgentUIMessage;

const userMessage = () =>
  ({ id: "user-1", role: "user", parts: [{ type: "text", text: "hi" }] }) as AgentUIMessage;

describe("makeMessageTiming", () => {
  it.effect("resumes the timing of the assistant message it continues", () =>
    Effect.gen(function* () {
      const carried = {
        startedAt: 1000,
        finishedAt: 5000,
        steps: [{ startedAt: 1000, finishedAt: 5000 }],
      };

      yield* TestClock.adjust("5 minutes");
      const meta = yield* makeMessageTiming([userMessage(), assistantMessage(carried)]);

      expect((yield* Ref.get(meta)).timing).toEqual(carried);
    }),
  );

  it.effect("resumes the usage of the assistant message it continues", () =>
    Effect.gen(function* () {
      const carried = { startedAt: 1000, steps: [] };

      const meta = yield* makeMessageTiming([assistantMessage(carried, usage(1200, 40))]);

      expect((yield* Ref.get(meta)).usage).toEqual(usage(1200, 40));
    }),
  );

  it.effect("appends the resumed run's steps instead of replacing the earlier ones", () =>
    Effect.gen(function* () {
      const carried = {
        startedAt: 0,
        finishedAt: 5000,
        steps: [{ startedAt: 0, finishedAt: 5000 }],
      };

      yield* TestClock.adjust("5 minutes");
      const meta = yield* makeMessageTiming([assistantMessage(carried)]);

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* TestClock.adjust("3 seconds");
      const closed = yield* recordStreamTiming({ part: finishStep(), meta });

      expect(closed?.timing?.steps).toEqual([
        { startedAt: 0, finishedAt: 5000 },
        { startedAt: 300_000, finishedAt: 303_000 },
      ]);
    }),
  );

  it.effect("starts fresh when the turn is not continuing an assistant message", () =>
    Effect.gen(function* () {
      const carried = { startedAt: 0, steps: [{ startedAt: 0, finishedAt: 5000 }] };

      yield* TestClock.adjust("2 seconds");
      const empty = yield* makeMessageTiming([]);
      const trailingUser = yield* makeMessageTiming([assistantMessage(carried), userMessage()]);

      expect((yield* Ref.get(empty)).timing).toEqual({ startedAt: 2000, steps: [] });
      expect((yield* Ref.get(trailingUser)).timing).toEqual({ startedAt: 2000, steps: [] });
    }),
  );

  it.effect("anchors a fresh turn to the start the sender published", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const meta = yield* makeMessageTiming([], 500);

      expect((yield* Ref.get(meta)).timing).toEqual({ startedAt: 500, steps: [] });
    }),
  );

  it.effect("keeps the original anchor when a resumed turn brings a newer one", () =>
    Effect.gen(function* () {
      const carried = {
        startedAt: 1000,
        finishedAt: 5000,
        steps: [{ startedAt: 1000, finishedAt: 5000 }],
      };

      yield* TestClock.adjust("5 minutes");
      const meta = yield* makeMessageTiming([assistantMessage(carried)], 290_000);

      expect((yield* Ref.get(meta)).timing).toEqual(carried);
    }),
  );

  it.effect("starts fresh when the continued message never recorded timing", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const meta = yield* makeMessageTiming([assistantMessage()]);

      expect((yield* Ref.get(meta)).timing).toEqual({ startedAt: 2000, steps: [] });
    }),
  );
});

describe("recordStreamTiming", () => {
  it.effect("emits nothing for chunks between step boundaries", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      expect(yield* recordStreamTiming({ part: chunk("text-delta"), meta })).toBeUndefined();
      expect(yield* recordStreamTiming({ part: chunk("reasoning-delta"), meta })).toBeUndefined();
    }),
  );

  it.effect("backdates the first step to the message start so the wait for the model counts", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* TestClock.adjust("2 seconds");
      const opened = yield* recordStreamTiming({ part: chunk("start-step"), meta });

      expect(opened?.timing?.steps).toEqual([{ startedAt: 0, finishedAt: 0 }]);
    }),
  );

  it.effect("spans a whole anchored turn from the moment the sender saw it start", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const meta = yield* makeMessageTiming([], 500);

      yield* TestClock.adjust("3 seconds");
      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* TestClock.adjust("6 seconds");
      const closed = yield* recordStreamTiming({ part: finishStep(), meta });

      expect(closed?.timing?.steps).toEqual([{ startedAt: 500, finishedAt: 11_000 }]);
    }),
  );

  it.effect("closes each step at the moment its finish chunk arrives", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* TestClock.adjust("3 seconds");
      const afterFirst = yield* recordStreamTiming({ part: finishStep(), meta });

      yield* TestClock.adjust("1 second");
      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* TestClock.adjust("5 seconds");
      const afterSecond = yield* recordStreamTiming({ part: finishStep(), meta });

      expect(afterFirst?.timing?.steps).toEqual([{ startedAt: 0, finishedAt: 3000 }]);
      expect(afterSecond?.timing?.steps).toEqual([
        { startedAt: 0, finishedAt: 3000 },
        { startedAt: 4000, finishedAt: 9000 },
      ]);
    }),
  );

  it.effect("captures each step's usage so the latest request's context size wins", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      const afterFirst = yield* recordStreamTiming({ part: finishStep(usage(1000, 50)), meta });

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      const afterSecond = yield* recordStreamTiming({ part: finishStep(usage(1800, 90)), meta });

      expect(afterFirst?.usage).toEqual(usage(1000, 50));
      expect(afterSecond?.usage).toEqual(usage(1800, 90));
    }),
  );

  it.effect("keeps the last step's usage when the stream finishes", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* recordStreamTiming({ part: finishStep(usage(1800, 90)), meta });
      const finished = yield* recordStreamTiming({ part: chunk("finish"), meta });

      expect(finished?.usage).toEqual(usage(1800, 90));
    }),
  );

  it.effect("stamps the message start on the first chunk and the end on the last", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const meta = yield* makeMessageTiming([]);

      const started = yield* recordStreamTiming({ part: chunk("start"), meta });

      yield* TestClock.adjust("7 seconds");
      const finished = yield* recordStreamTiming({ part: chunk("finish"), meta });

      expect(started?.timing).toEqual({ startedAt: 2000, steps: [] });
      expect(finished?.timing).toEqual({ startedAt: 2000, finishedAt: 9000, steps: [] });
    }),
  );

  it.effect("leaves finishedAt absent when the stream is cancelled mid-step", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* TestClock.adjust("4 seconds");
      const closed = yield* recordStreamTiming({ part: finishStep(), meta });

      yield* TestClock.adjust("6 seconds");
      yield* recordStreamTiming({ part: chunk("start-step"), meta });

      expect(closed?.timing?.finishedAt).toBeUndefined();
      expect(closed?.timing?.steps.at(-1)?.finishedAt).toBe(4000);
    }),
  );
});

describe("recordStreamTiming for tools", () => {
  it.effect("opens a tool on its first chunk and closes it when its result arrives", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), meta });
      yield* TestClock.adjust("1 second");
      const opened = yield* recordStreamTiming({
        part: chunk("tool-input-start", { id: "call-1", toolName: "RunCommand" }),
        meta,
      });
      yield* TestClock.adjust("2 seconds");
      const called = yield* recordStreamTiming({
        part: chunk("tool-call", { toolCallId: "call-1", toolName: "RunCommand" }),
        meta,
      });
      yield* TestClock.adjust("3 seconds");
      const finished = yield* recordStreamTiming({
        part: chunk("tool-result", { toolCallId: "call-1", toolName: "RunCommand" }),
        meta,
      });

      expect(opened?.timing?.tools).toEqual({ "call-1": { startedAt: 1000 } });
      expect(called).toBeUndefined();
      expect(finished?.timing?.tools).toEqual({ "call-1": { startedAt: 1000, finishedAt: 6000 } });
      expect(finished?.timing?.steps).toEqual([{ startedAt: 0, finishedAt: 0 }]);
    }),
  );

  it.effect("starts the clock at the call when no input streamed first", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* TestClock.adjust("2 seconds");
      const called = yield* recordStreamTiming({
        part: chunk("tool-call", { toolCallId: "call-1", toolName: "ReadFile" }),
        meta,
      });

      expect(called?.timing?.tools).toEqual({ "call-1": { startedAt: 2000 } });
    }),
  );

  it.effect("keeps a streaming tool open through its preliminary results", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("tool-call", { toolCallId: "call-1" }), meta });
      yield* TestClock.adjust("1 second");
      const preliminary = yield* recordStreamTiming({
        part: chunk("tool-result", { toolCallId: "call-1", preliminary: true }),
        meta,
      });
      yield* TestClock.adjust("4 seconds");
      const finished = yield* recordStreamTiming({
        part: chunk("tool-result", { toolCallId: "call-1", preliminary: false }),
        meta,
      });

      expect(preliminary).toBeUndefined();
      expect(finished?.timing?.tools).toEqual({ "call-1": { startedAt: 0, finishedAt: 5000 } });
    }),
  );

  it.effect("closes a tool that failed or was denied, once", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("tool-call", { toolCallId: "failed" }), meta });
      yield* recordStreamTiming({ part: chunk("tool-call", { toolCallId: "denied" }), meta });
      yield* TestClock.adjust("1 second");
      yield* recordStreamTiming({ part: chunk("tool-error", { toolCallId: "failed" }), meta });
      yield* TestClock.adjust("1 second");
      const denied = yield* recordStreamTiming({
        part: chunk("tool-output-denied", { toolCallId: "denied" }),
        meta,
      });
      const repeated = yield* recordStreamTiming({
        part: chunk("tool-error", { toolCallId: "failed" }),
        meta,
      });

      expect(denied?.timing?.tools).toEqual({
        failed: { startedAt: 0, finishedAt: 1000 },
        denied: { startedAt: 0, finishedAt: 2000 },
      });
      expect(repeated).toBeUndefined();
    }),
  );

  it.effect("ignores a result for a tool it never saw start", () =>
    Effect.gen(function* () {
      const meta = yield* makeMessageTiming([]);

      const orphan = yield* recordStreamTiming({
        part: chunk("tool-result", { toolCallId: "call-1" }),
        meta,
      });

      expect(orphan).toBeUndefined();
      expect((yield* Ref.get(meta)).timing.tools).toBeUndefined();
    }),
  );

  it.effect(
    "carries tool timing into the message it continues and drops it for a new segment",
    () =>
      Effect.gen(function* () {
        const carried = {
          startedAt: 0,
          steps: [{ startedAt: 0, finishedAt: 5000 }],
          tools: { "call-1": { startedAt: 1000 } },
        };
        const segmentReset = yield* Ref.make(false);
        const meta = yield* makeMessageTiming([assistantMessage(carried)]);

        yield* TestClock.adjust("6 seconds");
        const finished = yield* recordStreamTiming({
          part: chunk("tool-result", { toolCallId: "call-1" }),
          meta,
        });
        yield* Ref.set(segmentReset, true);
        const nextSegment = yield* recordStreamTiming({
          part: chunk("start-step"),
          meta,
          segmentReset,
        });

        expect(finished?.timing?.tools).toEqual({
          "call-1": { startedAt: 1000, finishedAt: 6000 },
        });
        expect(nextSegment?.timing?.tools).toBeUndefined();
      }),
  );
});
