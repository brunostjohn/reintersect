import { describe, expect, it } from "@effect/vitest";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { goldLabels, scriptMessages } from "@reintersect/chat-structuring/script";
import { CASCADE_SIMULATION, simulate } from "@reintersect/chat-structuring/simulate";
import { Array, Effect, Option } from "effect";
import { greedyMapping } from "#evals/structuring/assign/labels";
import {
  messageOutcomes,
  retrievalCount,
  summarizeOutcomes,
} from "#evals/structuring/assign/score";

const script = Option.getOrThrow(corpusById("stuck-agreed"));

const oracle = Effect.succeed;

describe("greedyMapping", () => {
  it("maps each predicted conversation to at most one gold conversation by overlap", () => {
    const mapping = greedyMapping([
      ["c1", "a"],
      ["c1", "a"],
      ["c1", "b"],
      ["c2", "b"],
      ["c3", "a"],
    ]);

    expect(mapping.get("c1")).toBe("a");
    expect(mapping.get("c2")).toBe("b");
    expect(mapping.has("c3")).toBe(false);
  });
});

describe("assign scoring", () => {
  it.effect("scores a gold-copying placer as perfect and counts dormant resumptions", () =>
    Effect.gen(function* () {
      const gold = goldLabels(script);
      const result = yield* simulate({
        script,
        config: CASCADE_SIMULATION,
        place: (request) => {
          const known = new Map(
            Array.filterMap(Array.fromIterable(request.labels), ([id, { conversation }]) =>
              Option.map(Option.fromNullable(gold.get(id)), (key) => [key, conversation] as const),
            ),
          );

          return oracle({
            placements: Array.map(request.targets, ({ id }) => {
              const key = gold.get(id) ?? "smalltalk";

              return {
                messageId: id,
                conversation: key === "smalltalk" ? key : (known.get(key) ?? `new:${key}`),
                confidence: 0.9,
                provisional: false,
                pinned: false,
                overridable: false,
                source: "oracle",
                batch: Option.none(),
              };
            }),
            escalated: [],
          });
        },
        retrieve: ({ dormant }) =>
          Array.map(dormant.slice(0, 6), (card, rank) => ({
            ...card,
            candidateSource: "retrieved" as const,
            retrievalRank: rank,
          })),
      });
      const outcomes = messageOutcomes(script, result);
      const summary = summarizeOutcomes(outcomes, retrievalCount(script, result.batches));

      expect(summary.messages).toBe(scriptMessages(script).length);
      expect(summary.accuracy.final).toBe(1);
      expect(summary.clustering.exactMatch.f1).toBeCloseTo(100, 6);
      expect(summary.smalltalk.precision).toBe(1);
      expect(summary.resumption.messages).toBeGreaterThan(0);
      expect(summary.resumptionAccuracy).toBe(1);
      expect(summary.retrieval.eligible).toBeGreaterThan(0);
    }),
  );
});
