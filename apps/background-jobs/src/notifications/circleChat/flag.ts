import {
  CIRCLE_CHAT_FLAG,
  CIRCLE_CHAT_NOTIFICATIONS_FLAG,
} from "@reintersect/effect/schema/circleChat";
import { Cache, Duration, Effect, Exit, Option } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";

const CHAT_NOTIFICATIONS_FLAG_CACHE_CAPACITY = 1000;
const CHAT_NOTIFICATIONS_FLAG_CACHE_TTL = Duration.seconds(60);

const evaluateChatNotifications = Effect.fn("circleChat.notifications.evaluateFlag")(function* (
  organizationId: string,
) {
  const chat = yield* evaluateOrganizationFlag({ flag: CIRCLE_CHAT_FLAG, organizationId });

  if (!chat) return false;

  return yield* evaluateOrganizationFlag({ flag: CIRCLE_CHAT_NOTIFICATIONS_FLAG, organizationId });
});

export class ChatNotificationsFlagCache extends Effect.Service<ChatNotificationsFlagCache>()(
  "@reintersect/background-jobs/ChatNotificationsFlagCache",
  {
    effect: Effect.gen(function* () {
      const flags = yield* Cache.makeWith({
        capacity: CHAT_NOTIFICATIONS_FLAG_CACHE_CAPACITY,
        lookup: evaluateChatNotifications,
        timeToLive: (exit) =>
          Exit.isSuccess(exit) ? CHAT_NOTIFICATIONS_FLAG_CACHE_TTL : Duration.zero,
      });

      return { isEnabled: (organizationId: string) => flags.get(organizationId) };
    }),
  },
) {}

export const chatNotificationsEnabled = Effect.fn("circleChat.notifications.enabled")(function* (
  organizationId: string,
) {
  const cache = yield* Effect.serviceOption(ChatNotificationsFlagCache);

  return yield* Option.match(cache, {
    onNone: () => evaluateChatNotifications(organizationId),
    onSome: (flags) => flags.isEnabled(organizationId),
  });
});
