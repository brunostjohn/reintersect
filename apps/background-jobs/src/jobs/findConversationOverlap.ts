import { Effect } from "effect";
import { findConversationOverlap, overlapResultLabel } from "#circleChat/overlap/find";
import { FindConversationOverlapDefinition } from "#jobDefinitions/findConversationOverlap";
import { implementJob } from "#lib/jobs/index";

export const FindConversationOverlap = implementJob(FindConversationOverlapDefinition, {
  run: Effect.fn("FindConversationOverlapJob.run")(function* (payload) {
    const result = yield* findConversationOverlap(payload);

    yield* Effect.annotateCurrentSpan({
      "circle_chat.overlap.result": overlapResultLabel(result),
    });
  }),
});
