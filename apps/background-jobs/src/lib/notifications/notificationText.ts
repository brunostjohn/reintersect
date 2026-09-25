import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { NotificationLineBreaks, NotificationTextPart } from "./types";
import { hasNode } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, pipe } from "effect";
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
