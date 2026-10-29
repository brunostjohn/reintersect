import type { StoryGate } from "@reintersect/effect/schema";
import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { sourcesEvidenceRefs } from "@reintersect/story-doc";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { filterCovered } from "#stories/access/covers";
import { normalizeEvidenceRefs } from "#stories/purge/refs";
import { currentRefGates, evidenceRefKey } from "#stories/regate/refGates";

export interface StoryRefCheck {
  readonly ref: StoryEvidenceRef;
  readonly readers: StoryGate | null;
}

export interface RefsStillCoveredOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly checks: ReadonlyArray<StoryRefCheck>;
}

export const refsStillCovered = Effect.fn("stories.interactive.refsStillCovered")(function* ({
  organizationId,
  audience,
  checks,
}: RefsStillCoveredOptions) {
  const refs = normalizeEvidenceRefs(Array.map(checks, ({ ref }) => ref));

  if (!Array.isNonEmptyReadonlyArray(refs)) return true;

  const current = yield* currentRefGates({ organizationId, refs });
  const gated = Array.filterMap(checks, ({ ref, readers }) =>
    Option.map(HashMap.get(current, evidenceRefKey(ref)), ({ target }) => ({ readers, target })),
  );

  if (!Array.isNonEmptyReadonlyArray(gated)) return true;

  const targets = Array.dedupe(Array.map(gated, ({ target }) => target));
  const coverageOf = (reader: StoryAudience) =>
    Effect.map(
      filterCovered({
        organizationId,
        audience: reader,
        gates: Array.map(targets, (target) => Option.some(target)),
      }),
      (covered) => HashSet.fromIterable(Array.getSomes(covered)),
    );
  const readerGates = Array.dedupe(
    Array.getSomes(Array.map(gated, ({ readers }) => Option.fromNullable(readers))),
  );

  const byAudience = yield* coverageOf(audience);
  const byGate = HashMap.fromIterable(
    yield* Effect.forEach(readerGates, (gate) =>
      Effect.map(coverageOf(StoryAudience.Gated({ gate })), (covered) => [gate, covered] as const),
    ),
  );

  const uncovered = Array.filter(
    gated,
    ({ readers, target }) =>
      !(
        HashSet.has(byAudience, target) ||
        Option.exists(
          Option.flatMap(Option.fromNullable(readers), (gate) => HashMap.get(byGate, gate)),
          (covered) => HashSet.has(covered, target),
        )
      ),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.rechecked_refs": refs.length,
    "stories.interactive.uncovered_refs": uncovered.length,
  });

  return !Array.isNonEmptyReadonlyArray(uncovered);
});

export interface CitesStillCoveredOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly gate: StoryGate | null;
  readonly sources: ReadonlyArray<ProvenanceSource>;
}

export const citesStillCovered = ({
  organizationId,
  audience,
  gate,
  sources,
}: CitesStillCoveredOptions) =>
  refsStillCovered({
    organizationId,
    audience,
    checks: Array.map(sourcesEvidenceRefs(sources), (ref) => ({ ref, readers: gate })),
  });
