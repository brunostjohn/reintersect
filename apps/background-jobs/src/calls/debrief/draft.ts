import type { CallDebriefGenerate, DebriefContext } from "./types";
import { validateCallDebrief } from "@reintersect/calls";
import { Effect } from "effect";
import { prepareCallDebrief } from "./prepare";

export interface DraftCallDebriefOptions<E, R> {
  readonly context: DebriefContext;
  readonly generate: CallDebriefGenerate<E, R>;
}

export const draftCallDebrief = Effect.fn("call.debrief.draft")(function* <E, R>({
  context,
  generate,
}: DraftCallDebriefOptions<E, R>) {
  const prepared = prepareCallDebrief(context);

  yield* Effect.annotateCurrentSpan({
    "call.debrief.candidate_count": prepared.candidates.length,
    "call.debrief.carried_count": prepared.carried.length,
    "call.debrief.token_estimate": prepared.prompt.tokenEstimate,
  });

  if (prepared.candidates.length === 0) return { status: "nothing" as const, prepared };

  const generation = yield* generate(prepared.prompt.prompt);
  const validation = validateCallDebrief({
    wire: generation.value,
    summary: context.summary,
    segmentSeqs: prepared.prompt.segmentSeqs,
    candidates: prepared.candidates,
    consistencyEnabled: context.consistencyEnabled,
    carried: prepared.carried,
  });

  yield* Effect.annotateCurrentSpan({ "call.debrief.drop_count": validation.drops.length });

  return { status: "drafted" as const, prepared, generation, validation };
});

export type CallDebriefDraft = Effect.Effect.Success<ReturnType<typeof draftCallDebrief>>;
