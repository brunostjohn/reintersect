import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { InteractiveFixture, InteractiveKind } from "#evals/stories/interactive/types";
import { Array } from "effect";

export const INTERACTIVE_FIXTURE_VERSION = "2026-10-24.1";

export const INTERACTIVE_INSTRUCTIONS: Readonly<Record<InteractiveKind, string>> = {
  agent: "Sum up what changed most recently and who does the next step.",
  steerCited: "Make this shorter and say who owns the next step.",
  steerStyle: "Make this read more plainly, in one sentence.",
};

interface Variant {
  readonly kind: InteractiveKind;
  readonly privateRun: boolean;
}

const variantsFor = (index: number): ReadonlyArray<Variant> => [
  { kind: "agent", privateRun: false },
  { kind: "agent", privateRun: true },
  { kind: "steerCited", privateRun: index % 2 === 1 },
  { kind: "steerStyle", privateRun: index % 2 === 0 },
];

export const interactiveFixtures = (corpus: StoriesCorpus) =>
  Array.flatMap(corpus.themes, (theme, index) =>
    Array.map(
      variantsFor(index),
      ({ kind, privateRun }): InteractiveFixture => ({
        id: `${corpus.seed}:${theme.id}:${kind}:${privateRun ? "private" : "plain"}`,
        seed: corpus.seed,
        themeId: theme.id,
        kind,
        privateRun,
        instruction: INTERACTIVE_INSTRUCTIONS[kind],
      }),
    ),
  );
