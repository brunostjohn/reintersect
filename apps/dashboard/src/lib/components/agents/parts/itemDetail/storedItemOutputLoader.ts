import type { StoredItemOutputLoader } from "./types";
import { Effect } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";

export const loadStoredItemOutput: StoredItemOutputLoader = ({ conversationId, itemId }, signal) =>
  ReintersectClientRuntime.runPromise(
    Effect.flatMap(APIClient, (client) =>
      client.Chat.chatItemOutput({ path: { id: conversationId, itemId } }),
    ).pipe(
      Effect.map(({ output }) => output),
      Effect.withSpan("agents.itemOutput.load", {
        attributes: { "gen_ai.conversation.id": conversationId, "transcript.item_id": itemId },
      }),
    ),
    { signal },
  );
