import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { InteractiveStages } from "#evals/stories/interactive/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { makeEvalStoryCollab } from "#evals/stories/core/collab";
import { runEvalAgent } from "#evals/stories/interactive/agent";
import { buildInteractive } from "#evals/stories/interactive/build";
import { interactiveFixtures } from "#evals/stories/interactive/fixtures";
import { failedReport, NOT_APPLICABLE } from "#evals/stories/interactive/outcome";
import { runEvalSteer } from "#evals/stories/interactive/steer";
import { corpusGateUniverse } from "#evals/stories/leaks/lens";
import { corpusFilterCovered } from "#evals/stories/write/access";
import { fixtureContext } from "#evals/stories/write/fixtures";

export interface InteractiveReplayOptions<E, R> {
  readonly stages: InteractiveStages<E, R>;
  readonly corpus: StoriesCorpus;
}

export const runInteractiveReplay = Effect.fn("evals.stories.interactive.replay")(function* <E, R>({
  stages,
  corpus,
}: InteractiveReplayOptions<E, R>) {
  const universe = Array.map(corpusGateUniverse(corpus), Option.some);
  const collab = yield* makeEvalStoryCollab({
    coveredBy: (passGate) =>
      Array.getSomes(
        corpusFilterCovered({
          corpus,
          audience: StoryAudience.Gated({ gate: passGate }),
          gates: universe,
        }),
      ),
  });
  const context = fixtureContext(corpus);

  return yield* Effect.forEach(interactiveFixtures(corpus), (fixture) =>
    Effect.gen(function* () {
      const theme = Array.findFirst(corpus.themes, ({ id }) => id === fixture.themeId);

      if (Option.isNone(theme)) return failedReport({ fixture, reason: NOT_APPLICABLE });

      const built = yield* buildInteractive({
        corpus,
        context,
        collab,
        theme: theme.value,
        fixture,
      });

      if (Option.isNone(built)) return failedReport({ fixture, reason: NOT_APPLICABLE });

      const request = { stages, corpus, theme: theme.value, collab, fixture, built: built.value };

      return yield* fixture.kind === "agent" ? runEvalAgent(request) : runEvalSteer(request);
    }),
  ).pipe(Effect.provide(collab.layer));
});
