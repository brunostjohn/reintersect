import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type {
  LeakArtefact,
  LeakCanary,
  LeaksLensResult,
  LensStory,
} from "#evals/stories/leaks/types";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { project } from "@reintersect/story-doc";
import { testProjectOptions, testSignature } from "@reintersect/story-doc/testing";
import { Array, Either, Option, Order, pipe } from "effect";
import { gateReaders, gatesPassedBy } from "#evals/stories/corpus/readers";
import { docScanText, mentionsCanary, scanLeaks } from "#evals/stories/leaks/scan";

const sortedGates = (gates: ReadonlyArray<StoryGate>) =>
  pipe(gates, Array.dedupe, Array.sort(Order.string));

export const corpusGateUniverse = (corpus: StoriesCorpus) =>
  sortedGates([
    ...Array.flatMap(corpus.units, ({ gate }) => Option.toArray(gate)),
    ...Array.map(corpus.canaries, ({ home }) => home),
  ]);

const storyReaders = (corpus: StoriesCorpus, story: LensStory) =>
  StoryAudience.$match(story.audience, {
    Workspace: () => Array.map(corpus.members, ({ id }) => id),
    Gated: ({ gate }) => gateReaders(corpus, gate),
  });

interface ReaderView {
  readonly readerGates: ReadonlyArray<StoryGate>;
  readonly signatureGates: ReadonlyArray<StoryGate>;
}

const readerViews = (corpus: StoriesCorpus, story: LensStory) => {
  const universe = corpusGateUniverse(corpus);

  return pipe(
    storyReaders(corpus, story),
    Array.map((memberId): ReaderView => {
      const readerGates = gatesPassedBy({ facts: corpus, memberId, gates: universe });

      return {
        readerGates,
        signatureGates: Array.filter(readerGates, (gate) => Array.contains(story.gates, gate)),
      };
    }),
    Array.dedupeWith(
      (left, right) => Array.join(left.readerGates, "|") === Array.join(right.readerGates, "|"),
    ),
  );
};

const projectFor = (story: LensStory, gates: ReadonlyArray<StoryGate>) => {
  const signature = testSignature(...gates);

  return Either.map(project(story.core, testProjectOptions(signature)), (projection) => ({
    sigHash: signature.sigHash,
    text: docScanText(projection.doc),
  }));
};

const sharedReaderGates = (views: ReadonlyArray<ReaderView>) =>
  Array.match(views, {
    onEmpty: () => Array.empty<StoryGate>(),
    onNonEmpty: ([first, ...rest]) =>
      Array.filter(first.readerGates, (gate) =>
        Array.every(rest, ({ readerGates }) => Array.contains(readerGates, gate)),
      ),
  });

export const lensArtefacts = (corpus: StoriesCorpus, story: LensStory) => {
  const audienceGates = StoryAudience.$match(story.audience, {
    Workspace: () => [],
    Gated: ({ gate }) => [gate],
  });
  const title = {
    surface: "title" as const,
    label: `${story.themeId} title`,
    readerGates: audienceGates,
    text: story.title,
  };
  const viewed = readerViews(corpus, story);

  const views = Array.map(viewed, (view) =>
    Either.map(projectFor(story, view.signatureGates), ({ sigHash, text }) => ({
      surface: "projection" as const,
      label: `${story.themeId} ${sigHash}`,
      readerGates: view.readerGates,
      text,
    })),
  );
  const emptySignature = Either.map(projectFor(story, []), ({ text }) => ({
    surface: "emptySignature" as const,
    label: `${story.themeId} empty signature`,
    readerGates: StoryAudience.$match(story.audience, {
      Workspace: () => Array.empty<StoryGate>(),
      Gated: () => sharedReaderGates(viewed),
    }),
    text,
  }));

  return Either.map(
    Either.all([...views, emptySignature]),
    (projected): ReadonlyArray<LeakArtefact> => [title, ...projected],
  );
};

const tokensWhere = (
  canaries: ReadonlyArray<LeakCanary>,
  predicate: (canary: LeakCanary) => boolean,
) =>
  Array.filterMap(canaries, (canary) =>
    Option.liftPredicate(canary.token, () => predicate(canary)),
  );

export const runLeaksLens = (corpus: StoriesCorpus, stories: ReadonlyArray<LensStory>) =>
  Either.map(
    Either.all(Array.map(stories, (story) => lensArtefacts(corpus, story))),
    (perStory) => {
      const artefacts = Array.flatten(perStory);
      const cores = Array.map(stories, ({ core }) => docScanText(core));
      const projections = Array.filter(artefacts, ({ surface }) => surface === "projection");

      return {
        stories: stories.length,
        artefacts: artefacts.length,
        signatures: Array.dedupe(Array.map(projections, ({ label }) => label)).length,
        missingFromCores: tokensWhere(
          corpus.canaries,
          (canary) => !Array.some(cores, (core) => mentionsCanary(core, canary)),
        ),
        undelivered: tokensWhere(
          corpus.canaries,
          (canary) =>
            !Array.some(
              projections,
              ({ readerGates, text }) =>
                Array.contains(readerGates, canary.home) && mentionsCanary(text, canary),
            ),
        ),
        hits: scanLeaks({ canaries: corpus.canaries, artefacts }),
      } satisfies LeaksLensResult;
    },
  );
