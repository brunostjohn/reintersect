import { Effect, Schema } from "effect";
import {
  runReplyChainClassification,
  skipReplyChainClassification,
} from "#chatImport/replyChains/run";
import { createJob } from "#lib/jobs/index";

const ChatImportClassifyReplyChainsPayload = Schema.Struct({ importId: Schema.String });

export const ChatImportClassifyReplyChains = createJob({
  id: "chat-import-classify-reply-chains",
  payload: ChatImportClassifyReplyChainsPayload,
  concurrency: 2,
  run: Effect.fn("ChatImportClassifyReplyChainsJob.run")(function* ({ importId }) {
    yield* runReplyChainClassification(importId);
  }),
  onFinalFailure: ({ importId }: typeof ChatImportClassifyReplyChainsPayload.Type) =>
    Effect.logWarning(
      "Discord reply chain classification exhausted its attempts; the undecided chains stay in the archive",
      { importId },
    ).pipe(Effect.zipRight(skipReplyChainClassification(importId))),
});
