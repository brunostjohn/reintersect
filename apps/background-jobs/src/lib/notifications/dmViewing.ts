import { messageViewingRedisKey, REALTIME_ACTIVITY_VIEWING_TTL } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { readLivePresenceInstances } from "./redis";

export const isRecipientViewingConversation = Effect.fn(
  "notifications.isRecipientViewingConversation",
)(function* (senderId: string, recipientId: string) {
  const instances = yield* readLivePresenceInstances(
    messageViewingRedisKey(senderId, recipientId),
    REALTIME_ACTIVITY_VIEWING_TTL,
  );

  return instances.some((instance) => instance.split(":", 1)[0] === recipientId);
});

export const recipientIsViewing = (senderId: string, recipientId: string) =>
  isRecipientViewingConversation(senderId, recipientId).pipe(
    Effect.catchTag("RedisError", (cause) =>
      Effect.logWarning("Failed to check direct-message viewing presence", {
        cause,
        recipientId,
      }).pipe(Effect.as(false)),
    ),
  );
