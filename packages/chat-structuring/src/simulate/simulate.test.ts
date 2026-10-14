import type { Placement } from "#rules/index";
import type { PlacementRequest, SimulationResult } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, pipe } from "effect";
import { SMALLTALK } from "#contract/index";
import { corpusById } from "#corpus/index";
import { scoreClustering, smalltalkAsSingletons } from "#metrics/index";
import { type ChatScript, defineScript, goldLabels } from "#script/index";
import { CASCADE_SIMULATION } from "./config.ts";
import { simulate } from "./simulate.ts";

interface PlacementOptions {
  readonly messageId: string;
  readonly conversation: string;
  readonly confidence: number;
}

const placement = ({ messageId, conversation, confidence }: PlacementOptions): Placement => ({
  messageId,
  conversation,
  confidence,
  provisional: confidence < 0.75,
  pinned: false,
  overridable: false,
  source: "test",
  batch: Option.none(),
});

const oracle = (script: ChatScript) => {
  const gold = goldLabels(script);

  return (request: PlacementRequest) => {
    const cardGold = new Map(
      Array.filterMap(Array.fromIterable(request.labels), ([id, { conversation }]) =>
        Option.map(Option.fromNullable(gold.get(id)), (key) => [key, conversation] as const),
      ),
    );

    return Effect.succeed({
      placements: Array.map(request.targets, ({ id }) => {
        const key = gold.get(id) ?? SMALLTALK;
        const conversation =
          key === SMALLTALK ? SMALLTALK : (cardGold.get(key) ?? `new:${key.replace(/\W/g, "-")}`);

        return placement({ messageId: id, conversation, confidence: 0.9 });
      }),
      escalated: [],
    });
  };
};

const finalLabels = (result: SimulationResult) =>
  new Map(
    Array.filterMap(result.timelines, ({ messageId, changes }) =>
      pipe(
        Array.last(changes),
        Option.flatMap(({ conversation }) => conversation),
        Option.map((conversation) => [messageId, conversation] as const),
      ),
    ),
  );

const TINY = defineScript({
  id: "sim-test",
  title: "Simulation test",
  description: "A burst, a pane reply and a slow follow-up",
  startAt: "2026-10-05T09:00:00.000Z",
  circles: [{ id: "team", name: "Team", source: "native" }],
  people: [
    { id: "ada", name: "Ada", kind: "member" },
    { id: "kai", name: "Kai", kind: "member" },
  ],
  conversations: [
    { key: "deploy", circleId: "team", title: "Friday deploy freeze" },
    { key: "lunch-order", circleId: "team", title: "Lunch order" },
  ],
  transcript: `
s01 0:00.0 ada deploy | deploy freeze starts at 5 today
s02 0:00.1 kai deploy | ok
s03 0:00.2 ada deploy | including hotfixes
s04 0:00.3 kai deploy | even the sentry one?
s05 0:00.4 ada deploy | yes
s06 0:00.5 kai deploy | fine
s07 0:00.6 ada deploy | thanks
s08 0:00.7 kai deploy | 👍
s09 0:00.8 ada lunch-order | who wants ramen
s10 0:30.0 kai deploy pane | freeze noted in the runbook
s11 3:00.0 kai lunch-order | me
`,
  events: [],
  expectations: { status: [], agreed: [], proactive: [] },
  mistakes: [],
});

const firstPass = (messageId: string) =>
  placement({ messageId, conversation: "new:only", confidence: messageId === "s11" ? 0.55 : 0.9 });

describe("simulate", () => {
  it.effect("reproduces the gold partition with an oracle placer", () =>
    Effect.gen(function* () {
      const script = Option.getOrThrow(corpusById("launch-week-tangle"));
      const result = yield* simulate({ script, place: oracle(script) });
      const score = scoreClustering({
        gold: smalltalkAsSingletons(goldLabels(script)),
        predicted: smalltalkAsSingletons(finalLabels(result)),
      });

      expect(result.violations).toBe(0);
      expect(score.exactMatch.f1).toBeCloseTo(100, 6);
    }),
  );

  it.effect("is deterministic", () =>
    Effect.gen(function* () {
      const script = Option.getOrThrow(corpusById("acks-and-turn-taking"));
      const first = yield* simulate({ script, place: oracle(script) });
      const second = yield* simulate({ script, place: oracle(script) });

      expect(first).toEqual(second);
    }),
  );

  it.effect("flushes a link batch at eight messages and pins the pane reply", () =>
    Effect.gen(function* () {
      const result = yield* simulate({ script: TINY, place: oracle(TINY) });
      const [first] = result.batches;
      const pane = Array.findFirst(result.timelines, ({ messageId }) => messageId === "s10");

      expect(first?.targetIds).toEqual(["s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08"]);
      expect(first?.atMs).toBe(700);
      expect(Array.flatMap(result.batches, ({ targetIds }) => targetIds)).not.toContain("s10");
      expect(Option.map(pane, ({ changes }) => Array.map(changes, ({ source }) => source))).toEqual(
        Option.some(["explicit"]),
      );
    }),
  );

  it.effect("moves a provisional label on recheck only past the hysteresis margin", () =>
    Effect.gen(function* () {
      const run = (recheckConfidence: number) =>
        simulate({
          script: TINY,
          place: (request) =>
            Effect.succeed({
              placements: Array.map(request.targets, ({ id }) =>
                request.pass === "recheck"
                  ? placement({
                      messageId: id,
                      conversation: SMALLTALK,
                      confidence: recheckConfidence,
                    })
                  : firstPass(id),
              ),
              escalated: [],
            }),
        });
      const labelOf = (result: SimulationResult) => finalLabels(result).get("s11");

      expect(labelOf(yield* run(0.65))).not.toBe("smalltalk");
      expect(labelOf(yield* run(0.75))).toBe("smalltalk");
    }),
  );

  it.effect("never changes a frozen label", () =>
    Effect.gen(function* () {
      const result = yield* simulate({
        script: TINY,
        config: { ...CASCADE_SIMULATION, freezeAfter: CASCADE_SIMULATION.recheckDelay },
        place: (request) =>
          Effect.succeed({
            placements: Array.map(request.targets, ({ id }) =>
              request.pass === "recheck"
                ? placement({ messageId: id, conversation: SMALLTALK, confidence: 1 })
                : placement({ messageId: id, conversation: "new:only", confidence: 0.55 }),
            ),
            escalated: [],
          }),
      });

      expect(Array.some(result.batches, ({ pass }) => pass === "recheck")).toBe(false);
    }),
  );

  it.effect("applies person corrections and counts placements outside the targets", () =>
    Effect.gen(function* () {
      const script = Option.getOrThrow(corpusById("correction-storm"));
      const result = yield* simulate({
        script,
        place: (request) =>
          Effect.map(oracle(script)(request), (passed) => ({
            ...passed,
            placements: [
              ...passed.placements,
              placement({ messageId: "not-a-target", conversation: SMALLTALK, confidence: 1 }),
            ],
          })),
      });
      const people = Array.filter(
        Array.flatMap(result.timelines, ({ changes }) => changes),
        ({ source }) => source === "person",
      );

      expect(result.violations).toBe(result.batches.length);
      expect(Array.map(people, ({ origin }) => origin)).toEqual(
        expect.arrayContaining(["person:move", "person:unfile", "person:split", "person:merge"]),
      );
    }),
  );
});
