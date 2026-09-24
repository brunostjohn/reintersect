import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { vi } from "vitest";
import {
  buildPostLinkJudgePrompt,
  explanationLabel,
  judgePostLinks,
  POST_LINK_EXPLANATION_MAX_WORDS,
  POST_LINK_JUDGE_CONFIDENCE_MIN,
  type PostLinkVerdict,
  selectJudgedLinks,
} from "#memory/postLinkJudge";
import { AiGenerationTestLayer } from "#testFixtures/aiGeneration";

const generated = vi.hoisted(() => ({
  fail: false,
  verdicts: [] as ReadonlyArray<{
    id: string;
    related: boolean;
    confidence: number;
    explanation: string;
  }>,
  prompts: [] as string[],
}));

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");

  class UnparseableModelOutput extends Schema.TaggedError<UnparseableModelOutput>()(
    "UnparseableModelOutput",
    {},
  ) {}

  return {
    generateObject: ({ prompt }: { prompt: string }) => {
      generated.prompts.push(prompt);

      return generated.fail
        ? EffectRuntime.fail(new UnparseableModelOutput())
        : EffectRuntime.succeed({ value: { verdicts: generated.verdicts } });
    },
  };
});

const CANDIDATES = [
  {
    excerpt: "The replica fell behind again.",
    postId: "post-replica",
    score: 0.9,
    title: "Replica lag",
  },
  {
    excerpt: "We moved the digest to 9am.",
    postId: "post-digest",
    score: 0.5,
    title: "Digest window",
  },
  {
    excerpt: "The invoices went out twice.",
    postId: "post-invoices",
    score: 0.3,
    title: "Duplicate invoices",
  },
];

const SOURCE = {
  excerpt: "The replica alarm fired twice this week.",
  postId: "post-source",
  title: "Replica alarm",
};

const REPLICA_EXPLANATION = "Reports the replication lag this alarm keeps firing on";

const DIGEST_EXPLANATION = "Decided the 9am digest window this thread is questioning";

const tooManyWords = Array.from(
  { length: POST_LINK_EXPLANATION_MAX_WORDS + 1 },
  (_, index) => `word${index}`,
).join(" ");

const verdict = (
  id: string,
  explanation: string,
  confidence = 0.95,
  related = true,
): PostLinkVerdict => ({ confidence, explanation, id, related });

describe("buildPostLinkJudgePrompt", () => {
  it("carries the judge instructions, the source and every candidate id", () => {
    const prompt = buildPostLinkJudgePrompt({ candidates: CANDIDATES, source: SOURCE });

    expect(prompt).toContain("Most candidates are not related.");
    expect(prompt).toContain("Never describe the two together");
    expect(prompt).toContain("Title: Replica alarm");
    expect(prompt).toContain("id: post-replica");
    expect(prompt).toContain("id: post-digest");
  });
});

describe("explanationLabel", () => {
  it("trims a trailing period and keeps a sentence within the word limit", () => {
    expect(explanationLabel(`  ${REPLICA_EXPLANATION}.  `)).toStrictEqual(
      Option.some(REPLICA_EXPLANATION),
    );
  });

  it("rejects an empty explanation and one past the word limit", () => {
    expect(explanationLabel("   ")).toStrictEqual(Option.none());
    expect(explanationLabel(tooManyWords)).toStrictEqual(Option.none());
  });
});

describe("selectJudgedLinks", () => {
  it("keeps the confident related verdicts, drops ids outside the set, and orders by score", () => {
    expect(
      selectJudgedLinks({
        candidates: CANDIDATES,
        verdicts: [
          verdict("post-digest", DIGEST_EXPLANATION),
          verdict("post-invented", "Invented by the model"),
          verdict("post-replica", REPLICA_EXPLANATION),
        ],
      }),
    ).toStrictEqual([
      { postId: "post-replica", reason: REPLICA_EXPLANATION, score: 0.9 },
      { postId: "post-digest", reason: DIGEST_EXPLANATION, score: 0.5 },
    ]);
  });

  it("drops a related verdict the model is not confident about", () => {
    expect(
      selectJudgedLinks({
        candidates: CANDIDATES,
        verdicts: [
          verdict("post-replica", REPLICA_EXPLANATION, POST_LINK_JUDGE_CONFIDENCE_MIN - 0.1),
          verdict("post-digest", DIGEST_EXPLANATION, POST_LINK_JUDGE_CONFIDENCE_MIN),
        ],
      }),
    ).toStrictEqual([{ postId: "post-digest", reason: DIGEST_EXPLANATION, score: 0.5 }]);
  });

  it("drops the unrelated verdicts, the empty ones and the ones past the word limit", () => {
    expect(
      selectJudgedLinks({
        candidates: CANDIDATES,
        verdicts: [
          verdict("post-replica", REPLICA_EXPLANATION, 0.95, false),
          verdict("post-digest", "   "),
          verdict("post-invoices", tooManyWords),
        ],
      }),
    ).toStrictEqual([]);
  });

  it("keeps at most two survivors", () => {
    expect(
      selectJudgedLinks({
        candidates: CANDIDATES,
        verdicts: [
          verdict("post-replica", REPLICA_EXPLANATION),
          verdict("post-digest", DIGEST_EXPLANATION),
          verdict("post-invoices", "Chases the duplicate invoice run behind this question"),
        ],
      }).map(({ postId }) => postId),
    ).toStrictEqual(["post-replica", "post-digest"]);
  });
});

describe("judgePostLinks", () => {
  it.effect("returns the surviving candidates when the model answers", () =>
    Effect.gen(function* () {
      generated.fail = false;
      generated.verdicts = [
        verdict("post-replica", REPLICA_EXPLANATION),
        verdict("post-digest", "", 0.1, false),
      ];

      expect(yield* judgePostLinks({ candidates: CANDIDATES, source: SOURCE })).toStrictEqual(
        Option.some([{ postId: "post-replica", reason: REPLICA_EXPLANATION, score: 0.9 }]),
      );
    }).pipe(Effect.provide(AiGenerationTestLayer)),
  );

  it.effect("keeps a judge that ran and kept nothing apart from a judge that failed", () =>
    Effect.gen(function* () {
      generated.fail = false;
      generated.verdicts = [verdict("post-replica", REPLICA_EXPLANATION, 0.2)];

      expect(yield* judgePostLinks({ candidates: CANDIDATES, source: SOURCE })).toStrictEqual(
        Option.some([]),
      );

      generated.fail = true;

      expect(yield* judgePostLinks({ candidates: CANDIDATES, source: SOURCE })).toStrictEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(AiGenerationTestLayer)),
  );

  it.effect("never calls the model without candidates", () =>
    Effect.gen(function* () {
      generated.fail = false;
      generated.prompts.length = 0;

      expect(yield* judgePostLinks({ candidates: [], source: SOURCE })).toStrictEqual(
        Option.some([]),
      );
      expect(generated.prompts).toStrictEqual([]);
    }).pipe(Effect.provide(AiGenerationTestLayer)),
  );
});
