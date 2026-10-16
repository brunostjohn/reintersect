import type { JSONContent } from "@tiptap/core";
import { Array, String } from "effect";
import { briefText } from "#ai/execute/text";
import { agentDocToMarkdown } from "./agentDocToMarkdown";
import { withMessageAttachments } from "./messageAttachments";

interface MessageParts {
  readonly body: JSONContent;
  readonly attachments: ReadonlyArray<JSONContent>;
}

const messageParts = (node: JSONContent): MessageParts => {
  if (node.type === "image" || node.type === "file" || node.type === "video") {
    return { body: { type: "doc", content: [] }, attachments: [node] };
  }

  const children = Array.map(node.content ?? [], messageParts);
  return {
    body: { ...node, content: Array.map(children, ({ body }) => body) },
    attachments: Array.flatMap(children, ({ attachments }) => attachments),
  };
};

type BoundedMessageTextOptions = Parameters<typeof withMessageAttachments>[0] & {
  readonly maxChars: number;
};

export const boundedMessageText = ({ maxChars, ...message }: BoundedMessageTextOptions) => {
  const document = withMessageAttachments(message);
  const text = String.trim(briefText(agentDocToMarkdown(document)));

  if (text.length <= maxChars) return { text, truncated: false };

  const { body, attachments } = messageParts(document);
  const bodyText = String.trim(briefText(agentDocToMarkdown(body)));
  const attachmentText = String.trim(
    briefText(agentDocToMarkdown({ type: "doc", content: [...attachments] })),
  );

  return {
    text: Array.filter(
      [String.trimEnd(bodyText.slice(0, maxChars)), attachmentText],
      String.isNonEmpty,
    ).join("\n\n"),
    truncated: bodyText.length > maxChars,
  };
};
