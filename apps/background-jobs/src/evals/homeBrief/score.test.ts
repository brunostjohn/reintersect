import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { readHomeBriefFixtures, validateHomeBriefFixture } from "./commands";
import { fixtureBriefEvents } from "./fixture";
import { aggregateHomeBriefScores, scoreHomeBrief } from "./score";

const CORPUS = `${import.meta.dirname}/fixtures`;

const fixtureNamed = (name: string) =>
  Effect.flatMap(readHomeBriefFixtures(CORPUS), (fixtures) =>
    Effect.map(
      Array.findFirst(fixtures, (candidate) => candidate.name === name),
      ({ value }) => value,
    ),
  );

const storyIdsOf = (events: ReturnType<typeof fixtureBriefEvents>) =>
  Array.filterMap(events, (event) =>
    event._tag === "story" ? Option.some(event.storyId) : Option.none(),
  );

describe("home brief eval", () => {
  it.effect("decodes every fixture and passes every model-free check", () =>
    Effect.gen(function* () {
      const fixtures = yield* readHomeBriefFixtures(CORPUS);

      const checked = Array.map(fixtures, validateHomeBriefFixture);

      expect(fixtures.length).toBeGreaterThanOrEqual(6);
      expect(fixtures.length).toBeLessThanOrEqual(10);
      expect(Array.flatMap(checked, ({ problems }) => problems)).toStrictEqual([]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("runs story moves through the production selection", () =>
    Effect.gen(function* () {
      const quiet = yield* fixtureNamed("03-quiet-move-excluded.json");
      const capped = yield* fixtureNamed("04-story-cap.json");
      const mixed = yield* fixtureNamed("02-stories-with-conversation-moves.json");

      expect(storyIdsOf(fixtureBriefEvents(quiet))).toStrictEqual(["story-support-rota"]);
      expect(storyIdsOf(fixtureBriefEvents(capped))).toStrictEqual([
        "story-team-offsite",
        "story-status-page",
        "story-partner-portal",
        "story-sandbox-limits",
      ]);
      expect(Array.map(fixtureBriefEvents(mixed), ({ _tag }) => _tag)).toStrictEqual([
        "agentRun",
        "decided",
        "moved",
        "story",
        "story",
        "recap",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("passes a brief that cites every story in plain, short sentences", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("01-story-moves-only.json");

      const events = fixtureBriefEvents(fixture);
      const score = scoreHomeBrief({
        fixture,
        events,
        output: {
          sentences: [
            {
              section: "moved",
              text: "Maya set the pricing page launch story to waiting on the partner brief.",
              eventIds: ["e1"],
              sure: true,
            },
            {
              section: "moved",
              text: "The billing migration story is done, and every workspace now bills on the new system.",
              eventIds: ["e2"],
              sure: true,
            },
          ],
        },
      });

      expect(score).toMatchObject({
        sentences: 2,
        dropped: 0,
        stories: { expected: 2, cited: 2, missing: [], outsideInput: [], absentShown: [] },
        budget: { withinCount: true, overWords: 0 },
        voice: [],
        passed: true,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("fails a brief that misses a story, names a dropped one or breaks the voice", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("03-quiet-move-excluded.json");

      const events = fixtureBriefEvents(fixture);
      const score = scoreHomeBrief({
        fixture,
        events,
        output: {
          sentences: [
            {
              section: "moved",
              text: "Rei says search relevance moved to doing, and the Q3 roadmap review went quiet!",
              eventIds: ["e1", "e9"],
              sure: true,
            },
          ],
        },
      });

      expect(score.stories).toMatchObject({
        missing: ["story-support-rota"],
        absentShown: ["story-q3-roadmap"],
      });
      expect(score.voice[0]?.violations).toStrictEqual(["shortenedName", "exclamation"]);
      expect(score.passed).toBe(false);
      expect(aggregateHomeBriefScores([score])).toMatchObject({
        scored: 1,
        passed: 0,
        storyCiteRate: 0,
        absentShownBriefs: 1,
        voiceDirtySentences: 1,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
