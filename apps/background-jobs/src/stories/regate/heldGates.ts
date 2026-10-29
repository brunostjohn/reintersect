import type { StoryGate } from "@reintersect/effect/schema";
import type { HeldNarrowing, HeldNarrowingOptions } from "./types.ts";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { coversGate } from "#stories/access/covers";
import { heldCheck, needsNarrowing, safeGates } from "./narrow.ts";

export const heldNarrowing = Effect.fn("stories.regate.heldNarrowing")(function* ({
  organizationId,
  gate,
  target,
  helds,
}: HeldNarrowingOptions) {
  const safe = yield* safeGates({
    organizationId,
    checks: Array.filterMap(helds, (held) => heldCheck({ held, gate, target })),
  });
  const unsafe = Array.dedupe(
    Array.filterMap(helds, (held) =>
      Option.filter(Option.fromNullable(held), (current) =>
        needsNarrowing({ held: current, gate, target, safe }),
      ),
    ),
  );
  const within = yield* Effect.filter(unsafe, (held) =>
    coversGate({
      organizationId,
      audience: StoryAudience.Gated({ gate }),
      gate: Option.some(held),
    }),
  );

  const narrowable = HashSet.fromIterable(within);

  return (held: StoryGate | null): HeldNarrowing => {
    if (!needsNarrowing({ held, gate, target, safe })) return "keep";
    if (held === null || HashSet.has(narrowable, held)) return "narrow";

    return "inexpressible";
  };
});
