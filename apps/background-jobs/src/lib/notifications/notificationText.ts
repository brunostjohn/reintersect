import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { NotificationLineBreaks, NotificationTextPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { conversationTitleText } from "@reintersect/effect/utils";
import { hasNode } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, String } from "effect";
import { inlineNotificationNodes, truncateInline } from "./notificationInline";

interface NotificationTextOptions {
  readonly type: TiptapContentType;
  readonly lineBreaks?: NotificationLineBreaks;
  readonly maxLength?: number;
}

export const NOTIFICATION_EXCERPT_MAX_LENGTH = 220;

export const NOTIFICATION_REPLY_MAX_LENGTH = 1000;

const RICH_NODE_TYPES = ["customEmoji", "mention"] as const;

export const text = (value: string): NotificationTextPart => ({ kind: "text", text: value });

export const inline = (document: JSONContent): NotificationTextPart => ({
  kind: "inline",
  document,
});

interface ConversationTitleSource {
  readonly title: JSONContent;
  readonly aiGeneratedTitle: string | null;
}

export const conversationTitleParts = Effect.fn("notifications.conversationTitleParts")(function* ({
  title,
  aiGeneratedTitle,
}: ConversationTitleSource) {
  const written = yield* convertToPlainText("title", title);

  const plain = Option.getOrElse(
    conversationTitleText({ written, machine: aiGeneratedTitle }),
    () => m.common_labels_untitled_post(),
  );

  return { plain, part: String.isNonEmpty(written.trim()) ? inline(title) : text(plain) };
});

export const notificationText = Effect.fn("notifications.notificationText")(function* (
  parts: ReadonlyArray<NotificationTextPart>,
  { type, lineBreaks = "collapse", maxLength }: NotificationTextOptions,
) {
  const assembled = pipe(
    parts,
    Array.flatMap(
      (part): ReadonlyArray<JSONContent> =>
        part.kind === "text"
          ? [{ type: "text", text: part.text }]
          : inlineNotificationNodes(part.document, { lineBreaks }),
    ),
  );
  const normalized = inlineNotificationNodes(
    { type: "paragraph", content: [...assembled] },
    { lineBreaks },
  );
  const content = maxLength === undefined ? normalized : truncateInline(normalized, maxLength);
  const rich: JSONContent = {
    type: "doc",
    content: [{ type: "paragraph", content: [...content] }],
  };

  const plain = yield* convertToPlainText(type, rich);

  return { plain, rich: hasNode(rich, RICH_NODE_TYPES) ? rich : undefined };
});
