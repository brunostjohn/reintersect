import type { UIMessageStreamWriter } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Fiber, TestClock } from "effect";
import { capHarnessTurn, HARNESS_TURN_CAP } from "./harnessTurnCap";

const collectingWriter = (written: Array<unknown>) =>
  ({
    write: (chunk: unknown) => {
      written.push(chunk);
    },
    merge: () => undefined,
    onError: undefined,
  }) as unknown as UIMessageStreamWriter<AgentUIMessage>;

describe("capHarnessTurn", () => {
  it.effect("stops a turn still running at the cap and ends it with a card", () =>
    Effect.gen(function* () {
      const written: Array<unknown> = [];

      const fiber = yield* Effect.never.pipe(
        capHarnessTurn({ writer: collectingWriter(written), agent: "claudeCode" }),
        Effect.fork,
      );

      yield* TestClock.adjust(HARNESS_TURN_CAP);

      expect(yield* Fiber.join(fiber)).toMatchObject({ _tag: "failed", attempt: 1 });
      expect(written).toMatchObject([
        {
          type: "data-agentError",
          data: {
            kind: "internal",
            title: "Claude Code couldn't finish this reply",
            detail: "Claude Code was still working after four hours, so the turn was stopped.",
          },
        },
      ]);
    }),
  );

  it.effect("lets a turn that ends in time through untouched", () =>
    Effect.gen(function* () {
      const written: Array<unknown> = [];

      const fiber = yield* Effect.succeed({ _tag: "completed" } as const).pipe(
        Effect.delay(Duration.hours(3)),
        capHarnessTurn({ writer: collectingWriter(written), agent: "claudeCode" }),
        Effect.fork,
      );

      yield* TestClock.adjust(Duration.hours(3));

      expect(yield* Fiber.join(fiber)).toStrictEqual({ _tag: "completed" });
      expect(written).toStrictEqual([]);
    }),
  );
});
