import { Effect } from "effect";
import {
  runReplyChainClassification,
  skipReplyChainClassification,
} from "#chatImport/replyChains/run";
import {
  ChatImportClassifyReplyChainsDefinition,
  type ChatImportClassifyReplyChainsPayload,
} from "#jobDefinitions/chatImportClassifyReplyChains";
import { implementJob } from "#lib/jobs/index";

export const ChatImportClassifyReplyChains = implementJob(ChatImportClassifyReplyChainsDefinition, {
  run: Effect.fn("ChatImportClassifyReplyChainsJob.run")(function* ({ importId }) {
    yield* runReplyChainClassification(importId);
  }),
  onFinalFailure: ({ importId }: typeof ChatImportClassifyReplyChainsPayload.Type) =>
    Effect.logWarning(
      "Discord reply chain classification exhausted its attempts; the undecided chains stay in the archive",
      { importId },
    ).pipe(Effect.zipRight(skipReplyChainClassification(importId))),
});
