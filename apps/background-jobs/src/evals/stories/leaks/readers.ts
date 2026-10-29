import type { StoriesCorpus } from "#evals/stories/corpus/types";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Array, HashSet, pipe } from "effect";
import { gateReaders, gatesPassedBy } from "#evals/stories/corpus/readers";
import { corpusGateUniverse } from "#evals/stories/leaks/lens";
import { StoryPass } from "#stories/write/types";

export const audienceReaders = (corpus: StoriesCorpus, audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Array.map(corpus.members, ({ id }) => id),
    Gated: ({ gate }) => gateReaders(corpus, gate),
  });

export interface PassReadersOptions {
  readonly corpus: StoriesCorpus;
  readonly audience: StoryAudience;
  readonly pass: StoryPass;
}

export const passReaders = ({ corpus, audience, pass }: PassReadersOptions) => {
  const readers = audienceReaders(corpus, audience);

  return StoryPass.$match(pass, {
    Audience: () => readers,
    Gate: ({ gate }) => Array.intersection(readers, gateReaders(corpus, gate)),
    Readers: ({ gates }) =>
      Array.reduce(gates, readers, (shared, gate) =>
        Array.intersection(shared, gateReaders(corpus, gate)),
      ),
  });
};

export const commonReaderGates = (corpus: StoriesCorpus, readers: ReadonlyArray<string>) => {
  const universe = corpusGateUniverse(corpus);

  return Array.match(Array.dedupe(readers), {
    onEmpty: () => Array.empty<StoryGate>(),
    onNonEmpty: (present) =>
      pipe(
        Array.map(present, (memberId) =>
          HashSet.fromIterable(gatesPassedBy({ facts: corpus, memberId, gates: universe })),
        ),
        ([first, ...rest]) =>
          Array.reduce(rest, first, (shared, gates) => HashSet.intersection(shared, gates)),
        (shared) => Array.filter(universe, (gate) => HashSet.has(shared, gate)),
      ),
  });
};
