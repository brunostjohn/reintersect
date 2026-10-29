import type { RefGate } from "#stories/regate/types";
import type { EvidenceRecheck } from "#stories/write/applyGates";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { Array, Effect, Option, pipe } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { provenanceKey } from "#stories/write/blockList";
import { storyOpCites } from "#stories/write/ops";
import { currentSourceGates } from "#stories/write/sourceGates";

const sameRefGates = (left: ReadonlyArray<RefGate>, right: ReadonlyArray<RefGate>) =>
  left.length === right.length &&
  Array.every(
    Array.zip(left, right),
    ([before, after]) => before.gate === after.gate && before.target === after.target,
  );

export interface RegateOnDriftOptions {
  readonly ctx: StoryPassContext;
  readonly recheck: EvidenceRecheck;
  readonly ops: ReadonlyArray<StoryOp>;
}

export const regateOnDrift = Effect.fn("stories.write.regateOnDrift")(function* ({
  ctx,
  recheck,
  ops,
}: RegateOnDriftOptions) {
  const scheduling = yield* StoryScheduling;

  const sources = pipe(
    Array.flatMap(ops, storyOpCites),
    Array.dedupe,
    Array.filterMap((key) => Option.fromNullable(ctx.evidence.get(key))),
    Array.map(({ provenance }) => provenance),
  );

  if (!Array.isNonEmptyReadonlyArray(sources)) return false;

  const now = yield* currentSourceGates({ organizationId: recheck.organizationId, sources });
  const drifted = Array.some(sources, (source) => {
    const key = provenanceKey(source);

    return !sameRefGates(recheck.sourceGates.get(key) ?? [], now.get(key) ?? []);
  });
  const skipped = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't ask for a story regate after its citations narrowed mid-write", {
      storyId: ctx.storyId,
      error: _tag,
    });

  yield* scheduling
    .requestRegate({
      organizationId: recheck.organizationId,
      scope: { _tag: "story", storyId: ctx.storyId },
    })
    .pipe(
      Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }),
      Effect.when(() => drifted),
    );
  yield* Effect.annotateCurrentSpan({
    "story.id": ctx.storyId,
    "stories.write.cited_sources_drifted": drifted,
  });

  return drifted;
});
