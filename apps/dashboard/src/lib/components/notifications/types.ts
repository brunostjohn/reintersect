import type { NotificationStreamEvent } from "@reintersect/effect/schema";

export interface NotificationSubscriptionOptions {
  onEvent: (event: NotificationStreamEvent) => void;
  onDisconnect: () => void;
}

export type CircleChatNotificationScenario =
  | "mention"
  | "inlineReply"
  | "waiting"
  | "loopDigest"
  | "inbox"
  | "loading";
