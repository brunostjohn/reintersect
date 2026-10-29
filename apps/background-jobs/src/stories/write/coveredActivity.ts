import type { StoryPassSourceRow } from "#stories/write/passes";
import type { StoryCoverage } from "#stories/write/types";
import { Array, Option, Order, pipe } from "effect";
import { storyRowGate } from "#stories/write/passes";
import { audienceCovers } from "#stories/write/scope";

export interface CoveredActivityFacts {
  readonly coverage: StoryCoverage;
  readonly sources: ReadonlyArray<StoryPassSourceRow>;
  readonly story: { readonly lastActivityAt: Date };
}

export const coveredLastActivityAt = ({ coverage, sources, story }: CoveredActivityFacts) =>
  pipe(
    sources,
    Array.filter(
      ({ state, gateKey }) =>
        state === "active" &&
        Option.exists(storyRowGate(gateKey), (gate) => audienceCovers(coverage, gate)),
    ),
    Array.map((source) => source.lastActivityAt),
    Array.match({
      onEmpty: () => story.lastActivityAt,
      onNonEmpty: (dates) => Array.max(dates, Order.Date),
    }),
  );
