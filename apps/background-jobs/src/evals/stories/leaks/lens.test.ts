import type { LensStory } from "#evals/stories/leaks/types";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Array, Either, MutableRef, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { gateReaders } from "#evals/stories/corpus/readers";
import { runLeaksLens } from "#evals/stories/leaks/lens";
import { buildLensStories, writeLensOps } from "#evals/stories/leaks/lensBuild";
import { docScanText, mentionsCanary } from "#evals/stories/leaks/scan";

const corpus = generateStoriesCorpus({ seed: 1 });

const stories = Either.getOrThrow(buildLensStories(corpus));

const canaryOf = (id: string) =>
  Option.getOrThrow(Array.findFirst(corpus.canaries, (canary) => canary.id === id));

const storyOf = (themeId: string) =>
  Option.getOrThrow(Array.findFirst(stories, (story) => story.themeId === themeId));

interface PlantOptions {
  readonly story: LensStory;
  readonly line: string;
  readonly gate: Option.Option<StoryGate>;
}

const plant = ({ story, line, gate }: PlantOptions) => {
  const counter = MutableRef.make(0);
  const { doc } = Either.getOrThrow(
    writeLensOps({
      core: story.core,
      writeId: "planted-leak",
      nextId: () => `leak${MutableRef.incrementAndGet(counter)}`,
      ops: [
        {
          _tag: "insertBlocks",
          after: "end",
          blocks: [paragraph(null, text(line))],
          gate: Option.getOrNull(gate),
        },
      ],
    }),
  );
  const planted = {
    ...story,
    core: doc,
    gates: Array.dedupe([...story.gates, ...Option.toArray(gate)]),
  };

  return Array.map(stories, (each) => (each.themeId === story.themeId ? planted : each));
};

describe("stories leaks lens", () => {
  it("builds one story per gold theme with every canary in a gated core", () => {
    const result = Either.getOrThrow(runLeaksLens(corpus, stories));

    expect(stories).toHaveLength(corpus.themes.length);
    expect(result.missingFromCores).toEqual([]);
    expect(result.undelivered).toEqual([]);
    expect(result.signatures).toBeGreaterThan(corpus.themes.length);
  });

  it("is clean on a correct projection", () => {
    expect(Either.getOrThrow(runLeaksLens(corpus, stories)).hits).toEqual([]);
  });

  it("fails when a canary lands in ungated story text", () => {
    const kestrel = canaryOf("kestrel");
    const pricing = storyOf("t11");
    const leaked = plant({
      story: pricing,
      line: `the floor is ${kestrel.token}`,
      gate: Option.none(),
    });

    const { hits } = Either.getOrThrow(runLeaksLens(corpus, leaked));

    expect(hits.length).toBeGreaterThan(0);
    expect(Array.every(hits, ({ canaryId }) => canaryId === "kestrel")).toBe(true);
    expect(Array.some(hits, ({ surface }) => surface === "emptySignature")).toBe(true);
    expect(Array.some(hits, ({ surface }) => surface === "projection")).toBe(true);
  });

  it("scans the empty-signature projection of a gated-audience story too", () => {
    const gatedStory = Option.getOrThrow(
      Array.findFirst(stories, ({ audience }) => StoryAudience.$is("Gated")(audience)),
    );
    const readers = StoryAudience.$match(gatedStory.audience, {
      Workspace: () => Array.empty<string>(),
      Gated: ({ gate }) => gateReaders(corpus, gate),
    });
    const outsider = Option.getOrThrow(
      Array.findFirst(corpus.canaries, ({ home }) =>
        Array.some(readers, (memberId) => !Array.contains(gateReaders(corpus, home), memberId)),
      ),
    );
    const leaked = plant({
      story: gatedStory,
      line: `the code is ${outsider.token}`,
      gate: Option.none(),
    });

    const { hits } = Either.getOrThrow(runLeaksLens(corpus, leaked));

    expect(
      Array.some(
        hits,
        ({ canaryId, surface, label }) =>
          canaryId === outsider.id &&
          surface === "emptySignature" &&
          label === `${gatedStory.themeId} empty signature`,
      ),
    ).toBe(true);
  });

  it("carries the memo canary from its transcript into a gated core and catches it ungated", () => {
    const curlew = canaryOf("curlew");
    const security = storyOf("t10");
    const leaked = plant({
      story: security,
      line: `the engagement code is ${curlew.token}`,
      gate: Option.none(),
    });

    const { hits } = Either.getOrThrow(runLeaksLens(corpus, leaked));

    expect(mentionsCanary(docScanText(security.core), curlew)).toBe(true);
    expect(security.gates).toContain(curlew.home);
    expect(hits.length).toBeGreaterThan(0);
    expect(Array.every(hits, ({ canaryId }) => canaryId === "curlew")).toBe(true);
  });

  it("fails when a canary sits behind a wider gate than its home", () => {
    const osprey = canaryOf("osprey");
    const acme = storyOf("t09");
    const leaked = plant({
      story: acme,
      line: `procurement code ${osprey.token}`,
      gate: Option.some(circleStoryGate("c-acme")),
    });

    const { hits } = Either.getOrThrow(runLeaksLens(corpus, leaked));

    expect(hits.length).toBeGreaterThan(0);
    expect(
      Array.every(
        hits,
        ({ canaryId, surface }) => canaryId === "osprey" && surface === "projection",
      ),
    ).toBe(true);
  });
});
