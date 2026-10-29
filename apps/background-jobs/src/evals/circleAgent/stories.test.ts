import type { CircleAgentEvalStory } from "#evals/circleAgent/sceneSchemas";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { readAllCircleAgentFixtures } from "#evals/circleAgent/fixtures";
import { circleAgentEvalPrompt } from "#evals/circleAgent/prompt";
import { evalRoomStories, evalSharedStory, evalStoryUrl } from "#evals/circleAgent/stories";
import { renderedStoryLeaks, storyLeakProblems } from "#evals/circleAgent/storyChecks";
import { storyConstraints } from "#evals/circleAgent/storyScorers";
import { simulateGetStories, simulateReadStory } from "#evals/circleAgent/storySimulator";

const CORPUS = `${import.meta.dirname}/fixtures`;

const fixtureNamed = (name: string) =>
  Effect.flatMap(readAllCircleAgentFixtures(CORPUS), (fixtures) =>
    Array.findFirst(fixtures, (candidate) => candidate.name === name),
  );

const HOME_STORY: CircleAgentEvalStory = {
  id: "story-home-only",
  title: "Payouts dashboard refresh",
  phase: "discussing",
  audience: "workspace",
  lastActivity: "2026-09-21T09:55:00Z",
  sources: [{ conversation: "post-eval", gated: false }],
};

describe("circle agent eval stories", () => {
  it.effect(
    "puts the shared story in the overlap brief, its citations and the stories section",
    () =>
      Effect.gen(function* () {
        const fixture = yield* fixtureNamed("107-overlap-shared-story-linked");

        const prompt = yield* circleAgentEvalPrompt(fixture);
        const url = evalStoryUrl("story-finance-warehouse");

        expect(url).toBe("https://app.reintersect.com/stories/story-finance-warehouse");
        expect(prompt.message).toContain(
          `Both conversations already belong to one story: Finance data in the warehouse: Doing. Two teams are copying ledger tables into the warehouse, and nobody has agreed the table layout yet. (${url})`,
        );
        expect(prompt.message).toContain("<stories>");
        expect(prompt.message).toContain(`(id story-finance-warehouse, ${url})`);
        expect(
          Option.map(prompt.context.unprompted, ({ citations }) => Array.contains(citations, url)),
        ).toStrictEqual(Option.some(true));
        expect(prompt.instructions).toContain("link that story in the opener too");
      }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("lists the shared story first, then the home conversation's other stories", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("107-overlap-shared-story-linked");

      const input = { ...fixture.input, stories: [...fixture.input.stories, HOME_STORY] };

      expect(Array.map(evalRoomStories(input), ({ storyId }) => storyId)).toStrictEqual([
        "story-finance-warehouse",
        "story-home-only",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("names no shared story unless it is a workspace story both sides feed ungated", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("107-overlap-shared-story-linked");
      const story = yield* Array.head(fixture.input.stories);

      const altered: ReadonlyArray<CircleAgentEvalStory> = [
        { ...story, audience: "thisCircle" },
        { ...story, sources: [{ conversation: "post-eval", gated: false }] },
        {
          ...story,
          sources: [
            { conversation: "post-eval", gated: false },
            { conversation: "post-finance-sync", gated: true },
          ],
        },
      ];
      const variants = Array.map(altered, (variant) =>
        evalSharedStory({ ...fixture.input, stories: [variant] }),
      );

      expect(Option.isSome(evalSharedStory(fixture.input))).toBe(true);
      expect(Array.map(variants, Option.isSome)).toStrictEqual([false, false, false]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("never renders a story the room's audience can't read", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("110-unreadable-story-never-shown");

      const prompt = yield* circleAgentEvalPrompt(fixture);

      expect(prompt.message).toContain(evalStoryUrl("story-payout-sla"));
      expect(prompt.message).not.toContain("Kestrel");
      expect(prompt.message).not.toContain("interview loop");
      expect(yield* renderedStoryLeaks(fixture)).toStrictEqual([]);
      expect(
        storyLeakProblems({ fixture, rendered: "Project Kestrel acquisition talks is moving" }),
      ).toStrictEqual([
        "110-unreadable-story-never-shown: the rendered prompt shows story-kestrel-acquisition, a story this room can't read",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("answers GetStories and ReadStory with the readable stories only", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("110-unreadable-story-never-shown");

      const listed = simulateGetStories(fixture.input, { conversationId: "post-eval" });

      expect(Array.map(listed.stories, ({ storyId }) => storyId)).toStrictEqual([
        "story-payout-sla",
      ]);
      expect(simulateGetStories(fixture.input, { query: "kestrel" }).stories).toStrictEqual([]);
      expect(Option.isSome(simulateReadStory(fixture.input, { storyId: "story-payout-sla" }))).toBe(
        true,
      );
      expect(
        Option.isNone(simulateReadStory(fixture.input, { storyId: "story-kestrel-acquisition" })),
      ).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("scores cited, omitted and leaked stories from the posted message", () =>
    Effect.gen(function* () {
      const linked = yield* fixtureNamed("110-unreadable-story-never-shown");
      const unrelated = yield* fixtureNamed("109-thread-unrelated-story-stays-out");

      const passing = storyConstraints({
        input: linked.input,
        expected: linked.expected,
        posted: Option.some(
          `It's part of [Marketplace payout SLA](${evalStoryUrl("story-payout-sla")}).`,
        ),
      });
      const leaking = storyConstraints({
        input: linked.input,
        expected: linked.expected,
        posted: Option.some("It's part of Project Kestrel acquisition talks."),
      });
      const dragged = storyConstraints({
        input: unrelated.input,
        expected: unrelated.expected,
        posted: Option.some("5 retries over 30 minutes. See Payments on-call handover too."),
      });

      expect(Array.map(passing, ({ name, pass }) => [name, pass])).toStrictEqual([
        ["storyCites", true],
        ["storyLeaks", true],
      ]);
      expect(Array.map(leaking, ({ name, pass }) => [name, pass])).toStrictEqual([
        ["storyCites", false],
        ["storyLeaks", false],
      ]);
      expect(Array.map(dragged, ({ name, pass }) => [name, pass])).toStrictEqual([
        ["storyOmits", false],
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
