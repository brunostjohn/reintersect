import type { JSONContent } from "@tiptap/core";
import {
  decodeQuoteAttrs,
  ExternalReferenceAttrsSchema,
  isQuoteNode,
  quoteCaption,
  serializeAgentMention,
} from "@reintersect/tiptap/isomorphic";
import { Either, Option, Schema } from "effect";

const BLOCK_SEPARATOR = "\n\n";
const BULLET_MARKER = "- ";
const QUOTE_LINE_PREFIX = "> ";
const QUOTE_BLANK_LINE = ">";

const externalReferenceToken = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(value), {
    onNone: () => "",
    onSome: ({ provider, identifier, url, title }) => {
      const attributes = Object.entries({ provider, identifier, url, ...(title ? { title } : {}) })
        .map(([key, attributeValue]) => {
          const escaped = attributeValue
            .replaceAll("&", "&amp;")
            .replaceAll('"', "&quot;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll("\n", "&#10;")
            .replaceAll("\r", "&#13;");

          return `${key}="${escaped}"`;
        })
        .join(" ");

      return `<ExternalReference ${attributes} />`;
    },
  });

const mentionToken = (attrs: JSONContent["attrs"]) => {
  const itemType = attrs?.itemType;
  const id = attrs?.id;
  const label = typeof attrs?.text === "string" ? attrs.text : undefined;

  if (typeof itemType === "string" && typeof id === "string") {
    const tag = serializeAgentMention({ itemType, id, label });

    if (tag) return tag;
  }

  return label ?? "";
};

const emojiToken = (attrs: JSONContent["attrs"]) => {
  const name = attrs?.name;

  return typeof name === "string" ? `:${name}:` : "";
};

const inlineToMarkdown = (node: JSONContent): string => {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "mention") return mentionToken(node.attrs);
  if (node.type === "externalReference") return externalReferenceToken(node.attrs);
  if (node.type === "emoji" || node.type === "customEmoji") return emojiToken(node.attrs);

  return (node.content ?? []).map(inlineToMarkdown).join("");
};

const prefixFirstLine = (value: string, marker: string, continuation: string) => {
  const [first = "", ...rest] = value.split("\n");

  return [
    `${marker}${first}`,
    ...rest.map((line) => (line.length === 0 ? line : `${continuation}${line}`)),
  ].join("\n");
};

const orderedListStart = (attrs: JSONContent["attrs"]) => {
  const start = attrs?.start;

  return typeof start === "number" ? start : 1;
};

const listToMarkdown = (node: JSONContent): string => {
  const start = orderedListStart(node.attrs);

  return (node.content ?? [])
    .map((item, index) => {
      const marker = node.type === "orderedList" ? `${start + index}. ` : BULLET_MARKER;
      const body = (item.content ?? []).map(blockToMarkdown).join("\n");

      return prefixFirstLine(body, marker, " ".repeat(marker.length));
    })
    .join("\n");
};

const quoteSourceToken = (attrs: JSONContent["attrs"]) =>
  Either.getRight(decodeQuoteAttrs(attrs)).pipe(
    Option.filter(({ source }) => source.kind === "post"),
    Option.flatMapNullable(({ source }) =>
      serializeAgentMention({ itemType: "post", id: source.id }),
    ),
  );

const quoteToMarkdown = (node: JSONContent) => {
  const caption = [quoteCaption(node.attrs), ...Option.toArray(quoteSourceToken(node.attrs))];
  const body = (node.content ?? [])
    .map(blockToMarkdown)
    .filter((block) => block.trim().length > 0)
    .join(BLOCK_SEPARATOR);
  const bodyLines = body.length === 0 ? [] : body.split("\n");

  return [caption.join(" "), ...bodyLines]
    .map((line) => (line.length === 0 ? QUOTE_BLANK_LINE : `${QUOTE_LINE_PREFIX}${line}`))
    .join("\n");
};

const blockToMarkdown = (node: JSONContent): string => {
  if (isQuoteNode(node)) return quoteToMarkdown(node);
  if (node.type === "bulletList" || node.type === "orderedList") return listToMarkdown(node);
  if (node.type === "paragraph") return (node.content ?? []).map(inlineToMarkdown).join("");
  if (node.type === "referenceBlock") return externalReferenceToken(node.attrs);
  if (
    node.type === "text" ||
    node.type === "mention" ||
    node.type === "emoji" ||
    node.type === "customEmoji" ||
    node.type === "externalReference"
  ) {
    return inlineToMarkdown(node);
  }

  return (node.content ?? []).map(blockToMarkdown).join(BLOCK_SEPARATOR);
};

export const agentDocToMarkdown = (doc: JSONContent): string =>
  (doc.content ?? [])
    .map(blockToMarkdown)
    .filter((block) => block.trim().length > 0)
    .join(BLOCK_SEPARATOR)
    .trim();
