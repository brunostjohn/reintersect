import { GenericError } from "@reintersect/effect/errors";
import { acquireGenerationLock } from "@reintersect/zero/server";
import { Effect } from "effect";

const LOCK_FAILED = "Failed to lock mutex";

export const lockChatGeneration = (conversationId: string) =>
  acquireGenerationLock(conversationId).pipe(
    Effect.tapError((error) => Effect.logError("Failed to lock mutex", error)),
    Effect.catchTags({
      GenerationInProgressException: ({ message }) => new GenericError({ message }),
      MutexLockNotOwnedError: () => new GenericError({ message: LOCK_FAILED }),
      RedisError: () => new GenericError({ message: LOCK_FAILED }),
      ParseError: () => new GenericError({ message: LOCK_FAILED }),
    }),
  );
