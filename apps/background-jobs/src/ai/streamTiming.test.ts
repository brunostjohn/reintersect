import type { TextStreamPart, ToolSet } from "ai";
import type { AgentMessageTiming, AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref, TestClock } from "effect";
import { makeMessageTiming, recordStreamTiming } from "./streamTiming";

const chunk = (type: string) => ({ type }) as unknown as TextStreamPart<ToolSet>;

const assistantMessage = (timing?: AgentMessageTiming) =>
  ({ id: "assistant-1", role: "assistant", parts: [], metadata: { timing } }) as AgentUIMessage;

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
      const timing = yield* makeMessageTiming([userMessage(), assistantMessage(carried)]);

      expect(yield* Ref.get(timing)).toEqual(carried);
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
      const timing = yield* makeMessageTiming([assistantMessage(carried)]);

      yield* recordStreamTiming({ part: chunk("start-step"), timing });
      yield* TestClock.adjust("3 seconds");
      const closed = yield* recordStreamTiming({ part: chunk("finish-step"), timing });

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

      expect(yield* Ref.get(empty)).toEqual({ startedAt: 2000, steps: [] });
      expect(yield* Ref.get(trailingUser)).toEqual({ startedAt: 2000, steps: [] });
    }),
  );

  it.effect("anchors a fresh turn to the start the sender published", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const timing = yield* makeMessageTiming([], 500);

      expect(yield* Ref.get(timing)).toEqual({ startedAt: 500, steps: [] });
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
      const timing = yield* makeMessageTiming([assistantMessage(carried)], 290_000);

      expect(yield* Ref.get(timing)).toEqual(carried);
    }),
  );

  it.effect("starts fresh when the continued message never recorded timing", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const timing = yield* makeMessageTiming([assistantMessage()]);

      expect(yield* Ref.get(timing)).toEqual({ startedAt: 2000, steps: [] });
    }),
  );
});

describe("recordStreamTiming", () => {
  it.effect("emits nothing for chunks between step boundaries", () =>
    Effect.gen(function* () {
      const timing = yield* makeMessageTiming([]);

      expect(yield* recordStreamTiming({ part: chunk("text-delta"), timing })).toBeUndefined();
      expect(yield* recordStreamTiming({ part: chunk("reasoning-delta"), timing })).toBeUndefined();
    }),
  );

  it.effect("backdates the first step to the message start so the wait for the model counts", () =>
    Effect.gen(function* () {
      const timing = yield* makeMessageTiming([]);

      yield* TestClock.adjust("2 seconds");
      const opened = yield* recordStreamTiming({ part: chunk("start-step"), timing });

      expect(opened?.timing?.steps).toEqual([{ startedAt: 0, finishedAt: 0 }]);
    }),
  );

  it.effect("spans a whole anchored turn from the moment the sender saw it start", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const timing = yield* makeMessageTiming([], 500);

      yield* TestClock.adjust("3 seconds");
      yield* recordStreamTiming({ part: chunk("start-step"), timing });
      yield* TestClock.adjust("6 seconds");
      const closed = yield* recordStreamTiming({ part: chunk("finish-step"), timing });

      expect(closed?.timing?.steps).toEqual([{ startedAt: 500, finishedAt: 11_000 }]);
    }),
  );

  it.effect("closes each step at the moment its finish chunk arrives", () =>
    Effect.gen(function* () {
      const timing = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), timing });
      yield* TestClock.adjust("3 seconds");
      const afterFirst = yield* recordStreamTiming({ part: chunk("finish-step"), timing });

      yield* TestClock.adjust("1 second");
      yield* recordStreamTiming({ part: chunk("start-step"), timing });
      yield* TestClock.adjust("5 seconds");
      const afterSecond = yield* recordStreamTiming({ part: chunk("finish-step"), timing });

      expect(afterFirst?.timing?.steps).toEqual([{ startedAt: 0, finishedAt: 3000 }]);
      expect(afterSecond?.timing?.steps).toEqual([
        { startedAt: 0, finishedAt: 3000 },
        { startedAt: 4000, finishedAt: 9000 },
      ]);
    }),
  );

  it.effect("stamps the message start on the first chunk and the end on the last", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("2 seconds");
      const timing = yield* makeMessageTiming([]);

      const started = yield* recordStreamTiming({ part: chunk("start"), timing });

      yield* TestClock.adjust("7 seconds");
      const finished = yield* recordStreamTiming({ part: chunk("finish"), timing });

      expect(started?.timing).toEqual({ startedAt: 2000, steps: [] });
      expect(finished?.timing).toEqual({ startedAt: 2000, finishedAt: 9000, steps: [] });
    }),
  );

  it.effect("leaves finishedAt absent when the stream is cancelled mid-step", () =>
    Effect.gen(function* () {
      const timing = yield* makeMessageTiming([]);

      yield* recordStreamTiming({ part: chunk("start-step"), timing });
      yield* TestClock.adjust("4 seconds");
      const closed = yield* recordStreamTiming({ part: chunk("finish-step"), timing });

      yield* TestClock.adjust("6 seconds");
      yield* recordStreamTiming({ part: chunk("start-step"), timing });

      expect(closed?.timing?.finishedAt).toBeUndefined();
      expect(closed?.timing?.steps.at(-1)?.finishedAt).toBe(4000);
    }),
  );
});
