import type { StoryNotificationRow } from "./NotificationItemPlayground.svelte";
import type { CircleChatNotificationScenario } from "./types";
import { m } from "@reintersect/copy/messages";
import { chatMessagePath, conversationPath, replyPath } from "@reintersect/effect/schema";
import { storyNotification } from "./NotificationItemPlayground.svelte";

const NOW = Date.UTC(2026, 9, 10, 9, 30);

const CIRCLE = "🎨Brand";
const TEAM_SLUG = "brand";
const CONVERSATION = "Pricing page launch";
const CONVERSATION_ID = "post-pricing-page";

const avatar = (fill: string) =>
  `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%23${fill}'/%3E%3C/svg%3E`;

const paragraph = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const text = (value: string) => ({ type: "text", text: value });

const mention = (name: string) => ({
  type: "mention",
  attrs: { id: "member-viewer", text: name, itemType: "person" },
});

const withLink = (row: StoryNotificationRow, redirectUrl: string, rowAvatar: string | null) =>
  ({ ...row, redirectUrl, avatar: rowAvatar }) as StoryNotificationRow;

const MENTION = withLink(
  storyNotification({
    id: "circle-chat-mention",
    subject: m.circle_chat_notify_mention_subject({ name: "Maya", circle: CIRCLE }),
    body: "@Sam can you send the wordmark files before lunch?",
    richBody: paragraph(mention("Sam"), text(" can you send the wordmark files before lunch?")),
    createdAt: NOW,
    workflow: "person-mentioned",
    data: { circleId: "circle-brand", messageId: "message-maya-wordmark" },
  }),
  chatMessagePath({ teamSlug: TEAM_SLUG, messageId: "message-maya-wordmark" }),
  avatar("a855f7"),
);

const INLINE_REPLY = withLink(
  storyNotification({
    id: "circle-chat-inline-reply",
    subject: m.circle_chat_notify_inline_reply_subject({ name: "Theo", circle: CIRCLE }),
    body: "Friday works. I'll book the review room.",
    createdAt: NOW - 120_000,
    workflow: "chat-inline-reply",
    data: { circleId: "circle-brand", messageId: "message-theo-friday", postId: null },
  }),
  chatMessagePath({ teamSlug: TEAM_SLUG, messageId: "message-theo-friday" }),
  avatar("0ea5e9"),
);

const INLINE_REPLY_IN_CONVERSATION = withLink(
  storyNotification({
    id: "circle-chat-inline-reply-conversation",
    subject: m.circle_chat_notify_inline_reply_subject_conversation({
      name: "Theo",
      title: CONVERSATION,
    }),
    body: "The annual toggle stays, the monthly one goes.",
    createdAt: NOW - 240_000,
    workflow: "chat-inline-reply",
    data: { circleId: "circle-brand", messageId: "message-theo-toggle", postId: CONVERSATION_ID },
  }),
  replyPath({ teamSlug: TEAM_SLUG, postId: CONVERSATION_ID, replyId: "message-theo-toggle" }),
  null,
);

const WAITING = withLink(
  storyNotification({
    id: "circle-chat-waiting",
    subject: m.circle_chat_notify_waiting_subject({ name: "Maya", title: CONVERSATION }),
    body: "@Sam can you confirm the annual discount before we ship?",
    richBody: paragraph(
      mention("Sam"),
      text(" can you confirm the annual discount before we ship?"),
    ),
    createdAt: NOW - 360_000,
    workflow: "conversation-waiting-on-you",
    data: { circleId: "circle-brand", postId: CONVERSATION_ID },
  }),
  replyPath({ teamSlug: TEAM_SLUG, postId: CONVERSATION_ID, replyId: "message-maya-discount" }),
  avatar("a855f7"),
);

const loopTally = (counts: ReadonlyArray<readonly ["agreed" | "decided" | "done", number]>) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(
    counts.map(([phase, count]) => m.circle_chat_notify_loop_tally({ count, phase })),
  );

const loopLine = (phase: "agreed" | "decided" | "done", title: string) =>
  m.circle_chat_notify_loop_line({ status: m.circle_chat_status_phase({ phase }), title });

const LOOP_DIGEST = withLink(
  storyNotification({
    id: "circle-chat-loop-digest",
    subject: m.circle_chat_notify_loop_subject({
      circle: CIRCLE,
      tally: loopTally([
        ["agreed", 2],
        ["decided", 1],
        ["done", 2],
      ]),
    }),
    body: [
      loopLine("done", "Wordmark export sizes"),
      loopLine("decided", CONVERSATION),
      loopLine("agreed", "Launch email subject line"),
      m.circle_chat_notify_loop_more({ count: 2 }),
    ].join("\n"),
    createdAt: NOW - 600_000,
    workflow: "conversation-loop-changes",
    data: { circleId: "circle-brand", conversationCount: 5 },
  }),
  "/circles/brand/conversations",
  null,
);

const LOOP_DIGEST_SINGLE = withLink(
  storyNotification({
    id: "circle-chat-loop-digest-single",
    subject: m.circle_chat_notify_loop_subject({ circle: CIRCLE, tally: loopTally([["done", 1]]) }),
    body: loopLine("done", "Wordmark export sizes"),
    createdAt: NOW - 900_000,
    workflow: "conversation-loop-changes",
    data: { circleId: "circle-brand", conversationCount: 1 },
  }),
  conversationPath({ teamSlug: TEAM_SLUG, postId: "post-wordmark-sizes" }),
  null,
);

export const CIRCLE_CHAT_NOTIFICATION_SCENARIOS: Record<
  CircleChatNotificationScenario,
  ReadonlyArray<StoryNotificationRow>
> = {
  mention: [MENTION],
  inlineReply: [INLINE_REPLY, INLINE_REPLY_IN_CONVERSATION],
  waiting: [WAITING],
  loopDigest: [LOOP_DIGEST, LOOP_DIGEST_SINGLE],
  inbox: [MENTION, INLINE_REPLY, WAITING, LOOP_DIGEST, LOOP_DIGEST_SINGLE],
  loading: [],
};
