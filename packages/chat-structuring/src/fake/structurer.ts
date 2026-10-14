import type { FakeStructuringEvent } from "./types.ts";
import { Array, Option } from "effect";
import { SMALLTALK } from "#contract/index";
import { type ChatScript, createPrng, type Gold, sortByTime } from "#script/index";
import { cardMoments, cards } from "./moments.ts";
import { placements, titles, withOpenings } from "./placement.ts";

export const fakeStructure = (script: ChatScript, seed: number) => {
  const prng = createPrng(seed);
  const placed = withOpenings(placements(script, prng));

  return sortByTime([
    ...placed,
    ...titles({ script, placed, prng }),
    ...cardMoments({ script, placed, prng }),
    ...cards(script),
  ]);
};

export const labelsAt = (events: ReadonlyArray<FakeStructuringEvent>, atMs: number) =>
  new Map(
    Array.filterMap(
      Array.takeWhile(sortByTime(events), (event) => event.atMs <= atMs),
      (event): Option.Option<readonly [string, Gold]> => {
        if (event.kind === "filed") return Option.some([event.messageId, event.conversation]);
        if (event.kind === "smalltalk") return Option.some([event.messageId, SMALLTALK]);
        if (event.kind === "moved") return Option.some([event.messageId, event.to]);

        return Option.none();
      },
    ),
  );
