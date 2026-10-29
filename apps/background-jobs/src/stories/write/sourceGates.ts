import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import { sourcesEvidenceRefs } from "@reintersect/story-doc";
import { Array, Effect, HashMap } from "effect";
import { normalizeEvidenceRefs } from "#stories/purge/refs";
import { currentRefGates, evidenceRefKey } from "#stories/regate/refGates";
import { provenanceKey } from "#stories/write/blockList";

export interface CurrentSourceGatesOptions {
  readonly organizationId: string;
  readonly sources: ReadonlyArray<ProvenanceSource>;
}

export const currentSourceGates = Effect.fn("stories.write.sourceGates")(function* ({
  organizationId,
  sources,
}: CurrentSourceGatesOptions) {
  const cited = Array.map(sources, (source) => ({
    key: provenanceKey(source),
    refs: sourcesEvidenceRefs([source]),
  }));

  const gates = yield* currentRefGates({
    organizationId,
    refs: normalizeEvidenceRefs(Array.flatMap(cited, ({ refs }) => refs)),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.write.source_gates_asked": cited.length,
    "stories.write.source_gates_gated": HashMap.size(gates),
  });

  return new Map(
    Array.map(
      cited,
      ({ key, refs }) =>
        [key, Array.filterMap(refs, (ref) => HashMap.get(gates, evidenceRefKey(ref)))] as const,
    ),
  );
});
