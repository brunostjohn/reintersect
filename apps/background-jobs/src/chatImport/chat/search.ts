import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { PROMOTION_THREADS_PER_JOB } from "#chatImport/constants";
import { indexChatImportConversations } from "#jobs/meilisearch/indexChatImportConversations";

export const indexImportedConversations = Effect.fn("chatImport.chat.indexConversations")(
  function* (postIds: ReadonlyArray<string>) {
    yield* Effect.forEach(
      Array.chunksOf(Array.dedupe(postIds), PROMOTION_THREADS_PER_JOB),
      (chunk) =>
        indexChatImportConversations({ postIds: chunk }).pipe(
          logAndIgnoreFailure({
            label: "Failed to index imported conversations",
            context: { conversations: chunk.length },
          }),
        ),
      { discard: true },
    );
  },
);
