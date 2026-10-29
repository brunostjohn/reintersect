import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type { AssignJudgeInput, AssignJudgeStory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Cause, ConfigProvider, Effect, Exit, Layer, Option } from "effect";
import { STORY_LIGHT_MODEL } from "#stories/model/routes";
import { StoryTaskFailedError } from "#stories/task/errors";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { judgeAssignment } from "./judge.ts";
import { STORY_ASSIGN_LINE_MAX_CHARS, STORY_ASSIGN_PROMPT_VERSION } from "./judgePrompt.ts";

const story = (id: string, title: string) =>
  ({
    id,
    title,
    emoji: Option.some("🚀"),
    now: Option.some(`${title} is waiting on the pricing call.`),
    recentSourceTitles: ["Kickoff", "Pricing sync"],
  }) satisfies AssignJudgeStory;

const INPUT = {
  unit: {
    kind: "conversation",
    title: "Launch checklist",
    line: Option.some("Moved the launch to Friday after the pricing call."),
    startedAt: new Date("2026-10-01T09:00:00.000Z"),
    lastActivityAt: new Date("2026-10-03T09:00:00.000Z"),
    place: Option.some("Product"),
  },
  stories: [story("story-launch", "Spring launch"), story("story-billing", "Billing cleanup")],
} satisfies AssignJudgeInput;

const ANSWER = { story: "s2", confidence: 0.8, reason: "Same billing cleanup work." };

interface RunJudgeOptions {
  readonly reply: (request: OpenRouterRequest, index: number) => Response;
  readonly input?: AssignJudgeInput;
  readonly privacy?: boolean;
}

const runJudge = ({ reply, input = INPUT, privacy = false }: RunJudgeOptions) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(reply);

    const exit = yield* judgeAssignment({ organizationId: "org-1", input, privacy }).pipe(
      Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)),
      Effect.exit,
    );
    const rows = yield* log.rows;

    return { exit, rows, requests: openRouter.requests };
  }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map())));

const answering = (answer: unknown) => () => openRouterAnswer(answer, 0.1);

describe("judgeAssignment", () => {
  it.effect("maps the chosen story handle back to its id on the light route", () =>
    Effect.gen(function* () {
      const { exit, rows, requests } = yield* runJudge({ reply: answering(ANSWER) });
      const result = yield* exit;

      expect(result).toMatchObject({
        storyId: Option.some("story-billing"),
        assigned: Option.some("story-billing"),
        confidence: 0.8,
        reason: ANSWER.reason,
        repaired: false,
        costUsd: 0.1,
        model: STORY_LIGHT_MODEL,
      });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        model: STORY_LIGHT_MODEL,
        reasoning: { effort: "low" },
      });
      expect(
        Array.map(rows, ({ task, promptVersion, outcome }) => ({ task, promptVersion, outcome })),
      ).toStrictEqual([
        { task: "assign", promptVersion: STORY_ASSIGN_PROMPT_VERSION, outcome: "accepted" },
      ]);
    }),
  );

  it.effect("shows the model handles and the activity, never the story ids", () =>
    Effect.gen(function* () {
      const longLine = "word ".repeat(80);
      const { requests } = yield* runJudge({
        reply: answering(ANSWER),
        input: {
          ...INPUT,
          unit: { ...INPUT.unit, line: Option.some(longLine), place: Option.none() },
        },
      });
      const sent = JSON.stringify(requests[0]?.messages);

      expect(sent).toContain(`\\"id\\": \\"s1\\"`);
      expect(sent).toContain(`\\"id\\": \\"s2\\"`);
      expect(sent).not.toContain("story-launch");
      expect(sent).toContain(`\\"circle\\": \\"private here\\"`);
      expect(sent).toContain("2026-10-01");
      expect(sent).toContain("Pricing sync");
      expect(sent).not.toContain(longLine.trimEnd());
      expect(sent).toContain(`${longLine.slice(0, STORY_ASSIGN_LINE_MAX_CHARS - 1).trimEnd()}…`);
    }),
  );

  it.effect.each([
    { case: "at the bar", confidence: 0.65, assigned: Option.some("story-billing") },
    { case: "under the bar", confidence: 0.64, assigned: Option.none() },
  ])("assigns only from 0.65 confidence: $case", ({ confidence, assigned }) =>
    Effect.gen(function* () {
      const { exit } = yield* runJudge({ reply: answering({ ...ANSWER, confidence }) });
      const result = yield* exit;

      expect(result.storyId).toStrictEqual(Option.some("story-billing"));
      expect(result.assigned).toStrictEqual(assigned);
    }),
  );

  it.effect("leaves the unit unassigned when no story fits", () =>
    Effect.gen(function* () {
      const { exit } = yield* runJudge({
        reply: answering({ story: null, confidence: 0.9, reason: "Small talk." }),
      });
      const result = yield* exit;

      expect(result.storyId).toStrictEqual(Option.none());
      expect(result.assigned).toStrictEqual(Option.none());
    }),
  );

  it.effect.each([
    {
      case: "the story isn't listed",
      answer: { ...ANSWER, story: "s7" },
      problem: "The answer names story s7, which isn't one of the listed stories.",
    },
    {
      case: "the story is a real id instead of a handle",
      answer: { ...ANSWER, story: "story-billing" },
      problem: "The answer names story story-billing, which isn't one of the listed stories.",
    },
    {
      case: "confidence is above 1",
      answer: { ...ANSWER, confidence: 1.2 },
      problem: "confidence must be from 0 to 1.",
    },
    {
      case: "confidence is below 0",
      answer: { ...ANSWER, confidence: -0.1 },
      problem: "confidence must be from 0 to 1.",
    },
  ])("spends exactly one repair when $case", ({ answer, problem }) =>
    Effect.gen(function* () {
      const { exit, rows, requests } = yield* runJudge({
        reply: (_, index) => openRouterAnswer(index === 0 ? answer : ANSWER, 0.1),
      });

      expect(Exit.map(exit, ({ repaired, assigned }) => ({ repaired, assigned }))).toStrictEqual(
        Exit.succeed({ repaired: true, assigned: Option.some("story-billing") }),
      );
      expect(requests).toHaveLength(2);
      expect(Array.map(rows, ({ outcome }) => outcome)).toStrictEqual(["problems", "accepted"]);
      expect(rows[0]?.problems).toStrictEqual([problem]);
      expect(JSON.stringify(requests[1]?.messages[3])).toContain(problem);
    }),
  );

  it.effect("fails the task when the repaired answer still names an unlisted story", () =>
    Effect.gen(function* () {
      const { exit, requests } = yield* runJudge({ reply: answering({ ...ANSWER, story: "s9" }) });

      expect(Option.flatMap(Exit.causeOption(exit), Cause.failureOption)).toStrictEqual(
        Option.some(
          new StoryTaskFailedError({
            task: "assign",
            reason: "invalid",
            model: STORY_LIGHT_MODEL,
            costUsd: 0.2,
          }),
        ),
      );
      expect(requests).toHaveLength(2);
    }),
  );

  it.effect("keeps a private room's material out of the task log", () =>
    Effect.gen(function* () {
      const { exit, rows } = yield* runJudge({ reply: answering(ANSWER), privacy: true });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(Array.map(rows, ({ input, output }) => ({ input, output }))).toStrictEqual([
        { input: Option.none(), output: Option.none() },
      ]);
    }),
  );
});
