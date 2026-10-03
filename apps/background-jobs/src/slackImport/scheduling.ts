import type { SlackImportScheduledCall, SlackImportSchedulingService } from "#slackImport/types";
import { Array, Context, Effect, Layer, Ref } from "effect";

export class SlackImportScheduling extends Context.Tag(
  "@reintersect/background-jobs/SlackImportScheduling",
)<SlackImportScheduling, SlackImportSchedulingService>() {}

export class SlackImportSchedulingRecorder extends Context.Tag(
  "@reintersect/background-jobs/SlackImportSchedulingRecorder",
)<SlackImportSchedulingRecorder, Ref.Ref<ReadonlyArray<SlackImportScheduledCall>>>() {}

export const SlackImportSchedulingTest = Layer.unwrapEffect(
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<SlackImportScheduledCall>>([]);

    const record = (call: SlackImportScheduledCall) => Ref.update(calls, Array.append(call));

    return Layer.merge(
      Layer.succeed(SlackImportSchedulingRecorder, calls),
      Layer.succeed(SlackImportScheduling, {
        proposal: (options) => record({ job: "proposal", ...options }),
        extras: (importId, options) => record({ job: "extras", importId, ...options }),
        messages: (partId, options) => record({ job: "messages", partId, ...options }),
        files: (options) => record({ job: "files", ...options }),
        promote: (options) => record({ job: "promote", ...options }),
        fold: (options) => record({ job: "fold", ...options }),
        finalize: (options) => record({ job: "finalize", ...options }),
        indexConversations: (postIds) => record({ job: "indexConversations", postIds }),
        summarizePost: (options) => record({ job: "summarizePost", ...options }),
        recomputeTopCommenters: (postId) => record({ job: "recomputeTopCommenters", postId }),
        avatars: (importId) => record({ job: "avatars", importId }),
        materializeDms: (options) => record({ job: "materializeDms", ...options }),
        scopeEmoji: (importId) => record({ job: "scopeEmoji", importId }),
        indexArchive: (options) => record({ job: "indexArchive", ...options }),
        probe: (options) => record({ job: "probe", ...options }),
        createCircles: (options) => record({ job: "createCircles", ...options }),
        materializeDmPair: (options) => record({ job: "materializeDmPair", ...options }),
      }),
    );
  }),
);
