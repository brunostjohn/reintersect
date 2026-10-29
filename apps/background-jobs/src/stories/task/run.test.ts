import type { StoryTask } from "#stories/model/routes";
import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type { StoryTaskLogRow } from "#stories/task/types";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import {
  Array,
  Clock,
  ConfigProvider,
  Duration,
  Effect,
  Either,
  Layer,
  MutableRef,
  Option,
  Schema,
} from "effect";
import { STORY_FRONTIER_MODEL, STORY_LIGHT_MODEL } from "#stories/model/routes";
import { StoryTaskFailedError } from "#stories/task/errors";
import { MALFORMED_STORY_ANSWER, STORY_REPAIR_PROMPT_VERSION } from "#stories/task/judge";
import { STORY_TASK_WITHHELD_PROBLEM } from "#stories/task/log";
import { runStoryTask } from "#stories/task/run";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  openRouterError,
  openRouterText,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";

const Verdict = Schema.Struct({
  story: Schema.NullOr(Schema.String),
  confidence: Schema.Number,
  reason: Schema.String,
});

const VERDICT = { story: "story-launch", confidence: 0.9, reason: "Same launch plan" };

const OVERCONFIDENT = { ...VERDICT, confidence: 2 };

const CONFIDENCE_PROBLEM = "confidence must be at most 1";

const REASON_NOTE = "reason should name the story";

const PROMPT_VERSION = "2026-10-24.1";

const REPAIR_PROMPT_VERSION = `${PROMPT_VERSION}+repair.${STORY_REPAIR_PROMPT_VERSION}`;

const PROMPT = {
  instructions: "Assign the unit to one story.",
  user: "Unit: the launch checklist moved to Friday.",
};

interface RunScriptedOptions {
  readonly reply: (request: OpenRouterRequest, index: number) => Response;
  readonly privacy?: boolean;
  readonly repairOnly?: (value: typeof Verdict.Type) => ReadonlyArray<string>;
}

const runScripted = ({ reply, privacy = false, repairOnly }: RunScriptedOptions) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(reply);

    const result = yield* runStoryTask({
      task: "assign",
      organizationId: "org-1",
      storyId: "story-launch",
      schema: Verdict,
      prompt: PROMPT,
      problems: ({ confidence }) => (confidence > 1 ? [CONFIDENCE_PROBLEM] : []),
      repairOnly,
      promptVersion: PROMPT_VERSION,
      privacy,
    }).pipe(
      Effect.either,
      Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)),
    );
    const rows = yield* log.rows;

    return { result, rows, requests: openRouter.requests };
  }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map())));

interface RunTracedOptions {
  readonly task: StoryTask;
  readonly privacy: boolean;
}

const runTraced = ({ task, privacy }: RunTracedOptions) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(() => openRouterAnswer(VERDICT, 0.25));

    yield* runStoryTask({
      task,
      organizationId: "org-1",
      storyId: "story-launch",
      schema: Verdict,
      prompt: PROMPT,
      problems: () => [],
      promptVersion: PROMPT_VERSION,
      privacy,
    }).pipe(Effect.provide(Layer.merge(log.layer, openRouter.layer)), provideTestAiTrace());

    const events = yield* posthog.getCapturedAiEvents;

    return Array.filter(events, ({ event }) => event === "$ai_generation");
  }).pipe(
    Effect.provide(AiObservabilityTestLayer),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

const TRACED_TASKS = Array.flatMap(
  ["theme", "assign", "distill", "brief"] as const,
  (task: StoryTask) => Array.map([false, true], (privacy): RunTracedOptions => ({ task, privacy })),
);

const instantSleepClock = () => {
  const now = MutableRef.make(0);
  const nanos = () => BigInt(Math.floor(MutableRef.get(now) * 1_000_000));

  return {
    [Clock.ClockTypeId]: Clock.ClockTypeId,
    unsafeCurrentTimeMillis: () => MutableRef.get(now),
    currentTimeMillis: Effect.sync(() => MutableRef.get(now)),
    unsafeCurrentTimeNanos: nanos,
    currentTimeNanos: Effect.sync(nanos),
    sleep: (duration: Duration.Duration) =>
      Effect.sync(() => {
        MutableRef.update(now, (millis) => millis + Duration.toMillis(duration));
      }),
  } satisfies Clock.Clock;
};

const rowSummaries = (rows: ReadonlyArray<StoryTaskLogRow>) =>
  Array.map(rows, ({ model, outcome, promptVersion, problems, costUsd }) => ({
    model,
    outcome,
    promptVersion,
    problems,
    costUsd,
  }));

describe("runStoryTask", () => {
  it.effect("returns the first answer when it passes the checks and logs the call", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: () => openRouterAnswer(VERDICT, 0.25),
      });

      expect(result).toStrictEqual(
        Either.right({
          value: VERDICT,
          costUsd: 0.25,
          latencyMs: 0,
          repaired: false,
          model: STORY_LIGHT_MODEL,
        }),
      );
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        model: STORY_LIGHT_MODEL,
        reasoning: { effort: "low" },
        messages: [
          { role: "system", content: [{ type: "text", text: PROMPT.instructions }] },
          { role: "user" },
        ],
      });
      expect(rows).toStrictEqual([
        {
          organizationId: "org-1",
          storyId: "story-launch",
          task: "assign",
          model: STORY_LIGHT_MODEL,
          promptVersion: PROMPT_VERSION,
          input: Option.some({
            instructions: PROMPT.instructions,
            messages: [{ role: "user", content: PROMPT.user }],
          }),
          output: Option.some(VERDICT),
          outcome: "accepted",
          problems: [],
          costUsd: 0.25,
          latencyMs: 0,
        },
      ]);
    }),
  );

  it.effect("spends one repair turn on problems and sums the cost of both calls", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) =>
          index === 0 ? openRouterAnswer(OVERCONFIDENT, 0.25) : openRouterAnswer(VERDICT, 0.5),
      });

      expect(result).toStrictEqual(
        Either.right({
          value: VERDICT,
          costUsd: 0.75,
          latencyMs: 0,
          repaired: true,
          model: STORY_LIGHT_MODEL,
        }),
      );
      expect(requests).toHaveLength(2);
      expect(requests[1]?.messages).toMatchObject([
        { role: "system" },
        { role: "user" },
        { role: "assistant", content: JSON.stringify(OVERCONFIDENT) },
        { role: "user" },
      ]);
      expect(JSON.stringify(requests[1]?.messages[3])).toContain(CONFIDENCE_PROBLEM);
      expect(rowSummaries(rows)).toStrictEqual([
        {
          model: STORY_LIGHT_MODEL,
          outcome: "problems",
          promptVersion: PROMPT_VERSION,
          problems: [CONFIDENCE_PROBLEM],
          costUsd: 0.25,
        },
        {
          model: STORY_LIGHT_MODEL,
          outcome: "accepted",
          promptVersion: REPAIR_PROMPT_VERSION,
          problems: [],
          costUsd: 0.5,
        },
      ]);
      expect(rows[0]?.output).toStrictEqual(Option.some(OVERCONFIDENT));
    }),
  );

  it.effect("fails as invalid when the repaired answer still has problems", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: () => openRouterAnswer(OVERCONFIDENT, 0.25),
      });

      expect(result).toStrictEqual(
        Either.left(
          new StoryTaskFailedError({
            task: "assign",
            reason: "invalid",
            model: STORY_LIGHT_MODEL,
            costUsd: 0.5,
          }),
        ),
      );
      expect(requests).toHaveLength(2);
      expect(Array.map(rows, ({ outcome }) => outcome)).toStrictEqual(["problems", "problems"]);
    }),
  );

  it.effect(
    "spends the repair turn on a repair-only note and keeps a repaired answer that still has it",
    () =>
      Effect.gen(function* () {
        const { result, rows, requests } = yield* runScripted({
          reply: () => openRouterAnswer(VERDICT, 0.25),
          repairOnly: ({ reason }) => (reason.includes("story-launch") ? [] : [REASON_NOTE]),
        });

        expect(result).toStrictEqual(
          Either.right({
            value: VERDICT,
            costUsd: 0.5,
            latencyMs: 0,
            repaired: true,
            model: STORY_LIGHT_MODEL,
          }),
        );
        expect(requests).toHaveLength(2);
        expect(JSON.stringify(requests[1]?.messages[3])).toContain(REASON_NOTE);
        expect(rowSummaries(rows)).toStrictEqual([
          {
            model: STORY_LIGHT_MODEL,
            outcome: "problems",
            promptVersion: PROMPT_VERSION,
            problems: [REASON_NOTE],
            costUsd: 0.25,
          },
          {
            model: STORY_LIGHT_MODEL,
            outcome: "accepted",
            promptVersion: REPAIR_PROMPT_VERSION,
            problems: [],
            costUsd: 0.25,
          },
        ]);
      }),
  );

  it.effect("makes no repair call when the first answer leaves no repair-only note", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* runScripted({
        reply: () => openRouterAnswer(VERDICT, 0.25),
        repairOnly: () => [],
      });

      expect(Either.map(result, ({ repaired }) => repaired)).toStrictEqual(Either.right(false));
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect("still fails as invalid when a hard problem outlasts the repair turn", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* runScripted({
        reply: () => openRouterAnswer(OVERCONFIDENT, 0.25),
        repairOnly: () => [REASON_NOTE],
      });

      expect(Either.isLeft(result)).toBe(true);
      expect(requests).toHaveLength(2);
    }),
  );

  it.effect("repairs an answer that isn't JSON", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) =>
          index === 0
            ? openRouterText("It belongs with the launch story.", 0.25)
            : openRouterAnswer(VERDICT, 0.5),
      });

      expect(result).toStrictEqual(
        Either.right({
          value: VERDICT,
          costUsd: 0.5,
          latencyMs: 0,
          repaired: true,
          model: STORY_LIGHT_MODEL,
        }),
      );
      expect(requests[1]?.messages[2]).toStrictEqual({
        role: "assistant",
        content: "It belongs with the launch story.",
      });
      expect(rows[0]).toMatchObject({
        outcome: "malformed",
        problems: [MALFORMED_STORY_ANSWER],
        costUsd: null,
      });
    }),
  );

  it.effect("repairs a schema mismatch and keeps the decode issues out of the problems", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) =>
          index === 0
            ? openRouterAnswer({ ...VERDICT, story: 42 }, 0.25)
            : openRouterAnswer(VERDICT, 0.5),
      });

      expect(Either.isRight(result)).toBe(true);
      expect(JSON.stringify(requests[1]?.messages[3])).toContain("actual 42");
      expect(Array.map(rows, ({ outcome, problems }) => ({ outcome, problems }))).toStrictEqual([
        { outcome: "malformed", problems: [MALFORMED_STORY_ANSWER] },
        { outcome: "accepted", problems: [] },
      ]);
    }),
  );

  it.effect("retries a transient 503 on the primary model, then answers on the fallback", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: ({ model }) =>
          model === STORY_LIGHT_MODEL ? openRouterError(503) : openRouterAnswer(VERDICT, 0.25),
      }).pipe(Effect.withClock(instantSleepClock()));
      const primaryCalls = Array.filter(requests, ({ model }) => model === STORY_LIGHT_MODEL);

      expect(
        Either.map(result, ({ value, model, repaired }) => ({ value, model, repaired })),
      ).toStrictEqual(
        Either.right({ value: VERDICT, model: STORY_FRONTIER_MODEL, repaired: false }),
      );
      expect(primaryCalls.length).toBeGreaterThan(1);
      expect(requests[requests.length - 1]).toMatchObject({
        model: STORY_FRONTIER_MODEL,
        reasoning: { effort: "low" },
      });
      expect(rowSummaries(rows)).toStrictEqual([
        {
          model: STORY_LIGHT_MODEL,
          outcome: "unavailable",
          promptVersion: PROMPT_VERSION,
          problems: [],
          costUsd: null,
        },
        {
          model: STORY_FRONTIER_MODEL,
          outcome: "accepted",
          promptVersion: PROMPT_VERSION,
          problems: [],
          costUsd: 0.25,
        },
      ]);
    }),
  );

  it.effect("falls back without retrying when the model has no endpoint", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* runScripted({
        reply: ({ model }) =>
          model === STORY_LIGHT_MODEL ? openRouterError(404) : openRouterAnswer(VERDICT, 0.25),
      });

      expect(Either.map(result, ({ model }) => model)).toStrictEqual(
        Either.right(STORY_FRONTIER_MODEL),
      );
      expect(Array.map(requests, ({ model }) => model)).toStrictEqual([
        STORY_LIGHT_MODEL,
        STORY_FRONTIER_MODEL,
      ]);
    }),
  );

  it.effect("fails as rejected on a client error without retrying or falling back", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({ reply: () => openRouterError(400) });

      expect(result).toStrictEqual(
        Either.left(
          new StoryTaskFailedError({
            task: "assign",
            reason: "rejected",
            model: STORY_LIGHT_MODEL,
            costUsd: null,
          }),
        ),
      );
      expect(requests).toHaveLength(1);
      expect(Array.map(rows, ({ outcome }) => outcome)).toStrictEqual(["rejected"]);
    }),
  );

  it.effect("nulls the logged input, output and problem text when the task is private", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* runScripted({
        privacy: true,
        reply: (_, index) =>
          index === 0 ? openRouterAnswer(OVERCONFIDENT, 0.25) : openRouterAnswer(VERDICT, 0.5),
      });

      expect(Either.map(result, ({ value }) => value)).toStrictEqual(Either.right(VERDICT));
      expect(
        Array.map(rows, ({ input, output, outcome, problems, costUsd }) => ({
          input,
          output,
          outcome,
          problems,
          costUsd,
        })),
      ).toStrictEqual([
        {
          input: Option.none(),
          output: Option.none(),
          outcome: "problems",
          problems: [`${STORY_TASK_WITHHELD_PROBLEM}: 1`],
          costUsd: 0.25,
        },
        {
          input: Option.none(),
          output: Option.none(),
          outcome: "accepted",
          problems: [],
          costUsd: 0.5,
        },
      ]);
    }),
  );
});

describe("runStoryTask telemetry", () => {
  it.effect.each(TRACED_TASKS)(
    "sends one PostHog generation for $task and keeps its content out when private is $privacy",
    ({ task, privacy }) =>
      Effect.gen(function* () {
        const generations = yield* runTraced({ task, privacy });
        const keys = Object.keys(generations[0]?.properties ?? {});

        expect(generations).toHaveLength(1);
        expect(generations[0]?.properties).toMatchObject({
          $ai_prompt_name: `story-${task}`,
          $ai_prompt_version: PROMPT_VERSION,
          $ai_span_name: `story_${task}`,
          feature: "stories",
          task,
        });
        expect({
          input: keys.includes("$ai_input"),
          output: keys.includes("$ai_output_choices"),
        }).toStrictEqual({ input: !privacy, output: !privacy });
      }),
  );
});
