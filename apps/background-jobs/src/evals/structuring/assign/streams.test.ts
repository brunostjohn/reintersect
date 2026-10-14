import { describe, expect, it } from "@effect/vitest";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { scriptMessages } from "@reintersect/chat-structuring/script";
import { simulate } from "@reintersect/chat-structuring/simulate";
import { Array, Effect, Option, Record } from "effect";
import { predictionFileName } from "#evals/structuring/artifacts";
import { goldStreams, predictionRows, streamIdOf } from "#evals/structuring/assign/streams";

const fixtures = { corpus: "fixtures", split: "test" } as const;

describe("scorer streams", () => {
  it("names streams stably per corpus, script and circle", () => {
    const launch = Option.getOrThrow(corpusById("launch-week-tangle"));
    const twoCircles = Option.getOrThrow(corpusById("same-topic-two-circles"));

    expect(streamIdOf({ selection: fixtures, script: launch }, "launch")).toBe(
      "fixtures:launch-week-tangle",
    );
    expect(streamIdOf({ selection: fixtures, script: twoCircles }, "leadership")).toBe(
      "fixtures:same-topic-two-circles/leadership",
    );
    expect(
      streamIdOf(
        {
          selection: { corpus: "irc", split: "test" },
          script: { ...launch, id: "irc-test-2005-07-06_14" },
        },
        "ubuntu",
      ),
    ).toBe("irc-ubuntu:2005-07-06_14");
    expect(predictionFileName("cascade:final")).toBe("predictions.cascade-final.jsonl");
  });

  it("writes one dev-split gold stream per circle with every scored message", () => {
    const script = Option.getOrThrow(corpusById("same-topic-two-circles"));
    const streams = goldStreams({ selection: fixtures, script });

    expect(Array.map(streams, ({ streamId, split, corpus }) => [streamId, split, corpus])).toEqual([
      ["fixtures:same-topic-two-circles/eng", "dev", "fixtures"],
      ["fixtures:same-topic-two-circles/leadership", "dev", "fixtures"],
    ]);
    expect(Array.reduce(streams, 0, (sum, { gold }) => sum + Record.size(gold))).toBe(
      scriptMessages(script).length,
    );
    expect(
      Array.every(streams, ({ messages, gold }) =>
        Array.every(messages, ({ id }) => Record.has(gold, id)),
      ),
    ).toBe(true);
  });

  it.effect("writes one prediction per stream and system without a bare new label", () =>
    Effect.gen(function* () {
      const script = Option.getOrThrow(corpusById("acks-and-turn-taking"));
      const result = yield* simulate({
        script,
        place: (request) =>
          Effect.succeed({
            placements: Array.map(request.targets, ({ id }) => ({
              messageId: id,
              conversation: "new:all",
              confidence: 0.9,
              provisional: false,
              pinned: false,
              overridable: false,
              source: "test",
              batch: Option.none(),
            })),
            escalated: [],
          }),
      });
      const [row] = predictionRows({
        selection: fixtures,
        script,
        result,
        pipeline: "cascade",
        pass: "final",
      });

      expect(row?.system).toBe("cascade:final");
      expect(row?.streamId).toBe("fixtures:acks-and-turn-taking");
      expect(Array.some(Record.values(row?.assignments ?? {}), (label) => label === "new")).toBe(
        false,
      );
      expect(Record.size(row?.assignments ?? {})).toBe(scriptMessages(script).length);
    }),
  );
});
