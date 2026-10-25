import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { encodeCallSummaryTargetParam, getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl, untrustedContent } from "@reintersect/effect/utils";
import {
  AGENT_BLOCK,
  decodeAgentBlockAttrs,
  decodeIntegrationBlockAttrs,
  decodeQuoteAttrs,
  ExternalReferenceAttrsSchema,
  INTEGRATION_BLOCK,
  isQuoteNode,
  PollAttrsSchema,
  pollText,
  quoteCaption,
  serializeAgentMention,
  tableToMarkdown,
  VOICE_MEMO,
  voiceMemoAttrsOption,
  voiceMemoPendingMarker,
} from "@reintersect/tiptap/isomorphic";
import { Array, DateTime, Either, HashMap, Match, Option, Schema } from "effect";

type VoiceMemoTexts = HashMap.HashMap<string, string>;

const BLOCK_SEPARATOR = "\n\n";
const BULLET_MARKER = "- ";
const QUOTE_LINE_PREFIX = "> ";
const QUOTE_BLANK_LINE = ">";
const INTEGRATION_BLOCK_SOURCE = "the app that owns this block";

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");

const jsxAttributes = (record: Record<string, string>) =>
  Object.entries(record)
    .map(([key, value]) => `${key}="${escapeAttribute(value)}"`)
    .join(" ");

const VideoTokenAttrs = Schema.Struct({ id: Schema.NonEmptyTrimmedString });

const TitledAssetTokenAttrs = Schema.Struct({
  id: Schema.NonEmptyTrimmedString,
  title: Schema.optional(Schema.NullOr(Schema.Trim)),
});

const VideoMomentTokenAttrs = Schema.Struct({
  assetId: Schema.NonEmptyTrimmedString,
  timeMs: Schema.NonNegative.pipe(Schema.finite()),
  label: Schema.optional(Schema.Trim),
});

const externalReferenceToken = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(value), {
    onNone: () => "",
    onSome: ({ provider, identifier, url, title }) =>
      `<ExternalReference ${jsxAttributes({ provider, identifier, url, ...(title ? { title } : {}) })} />`,
  });

const videoToken = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(VideoTokenAttrs)(value), {
    onNone: () => "",
    onSome: ({ id }) => `<Video ${jsxAttributes({ assetId: id })} />`,
  });

const imageToken = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(TitledAssetTokenAttrs)(value), {
    onNone: () => "",
    onSome: ({ id, title }) =>
      `<Image ${jsxAttributes({ assetId: id, ...(title ? { title } : {}) })} />`,
  });

const fileToken = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(TitledAssetTokenAttrs)(value), {
    onNone: () => "",
    onSome: ({ id, title }) =>
      `<FileDownload ${jsxAttributes({ attachmentId: id, ...(title ? { label: title } : {}) })} />`,
  });

const videoMomentToken = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(VideoMomentTokenAttrs)(value), {
    onNone: () => "",
    onSome: ({ assetId, timeMs, label }) =>
      `<AssetRef ${jsxAttributes({ assetId, time: String(Math.floor(timeMs / 1000)), ...(label ? { label } : {}) })} />`,
  });

const agentBlockToken = (value: unknown) =>
  Either.match(decodeAgentBlockAttrs(value), {
    onLeft: () => "",
    onRight: ({ kind, id }) => `<AgentBlock ${jsxAttributes({ kind, id })} />`,
  });

const integrationBlockToMarkdown = (value: unknown) =>
  Either.match(decodeIntegrationBlockAttrs(value), {
    onLeft: () => "",
    onRight: ({ blockId, appId, blockType, title, summary }) =>
      `<IntegrationBlock ${jsxAttributes({ blockId, appId, blockType, title })} />\n${untrustedContent({ source: INTEGRATION_BLOCK_SOURCE, text: summary })}`,
  });

const voiceMemoToMarkdown = (value: unknown, voiceMemos: VoiceMemoTexts) =>
  Option.match(voiceMemoAttrsOption(value), {
    onNone: () => "",
    onSome: (memo) =>
      Option.getOrElse(HashMap.get(voiceMemos, memo.id), () => voiceMemoPendingMarker(memo)),
  });

const pollToMarkdown = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(value), {
    onNone: () => "",
    onSome: (poll) => {
      const header = [
        `Poll ${poll.id}`,
        poll.allowMultiple ? "multiple answers allowed" : "single choice",
        ...Option.fromNullable(poll.closesAt).pipe(
          Option.map((closesAt) => `deadline ${DateTime.formatIso(DateTime.unsafeMake(closesAt))}`),
          Option.toArray,
        ),
      ].join("; ");

      return `[${header}]\n${pollText(poll)}`;
    },
  });

const mentionToken = (attrs: JSONContent["attrs"]) => {
  const itemType = attrs?.itemType;
  const id = attrs?.id;
  const label = typeof attrs?.text === "string" ? attrs.text : undefined;

  if (typeof itemType === "string" && typeof id === "string") {
    const tag = serializeAgentMention({ itemType, id, label });

    if (tag) return tag;
    if (itemType === "app" && label) return `@${label}`;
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
  if (node.type === "videoMoment") return videoMomentToken(node.attrs);

  return (node.content ?? []).map(inlineToMarkdown).join("");
};

const paragraphToMarkdown = (node: JSONContent) =>
  (node.content ?? []).map(inlineToMarkdown).join("");

const isTable = (node: JSONContent) => node.type === "table";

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

const listItemBodyToMarkdown = (blocks: ReadonlyArray<JSONContent>, voiceMemos: VoiceMemoTexts) =>
  blocks
    .map((block, index) =>
      Option.match(Array.get(blocks, index - 1), {
        onNone: () => blockToMarkdown(block, voiceMemos),
        onSome: (previous) =>
          `${isTable(previous) || isTable(block) ? BLOCK_SEPARATOR : "\n"}${blockToMarkdown(block, voiceMemos)}`,
      }),
    )
    .join("");

const listToMarkdown = (node: JSONContent, voiceMemos: VoiceMemoTexts): string => {
  const start = orderedListStart(node.attrs);

  return (node.content ?? [])
    .map((item, index) => {
      const marker = node.type === "orderedList" ? `${start + index}. ` : BULLET_MARKER;
      const body = listItemBodyToMarkdown(item.content ?? [], voiceMemos);

      return prefixFirstLine(body, marker, " ".repeat(marker.length));
    })
    .join("\n");
};

const callSegmentsToken = ({ id, fromSeq, toSeq }: QuoteCallSource) =>
  fromSeq === toSeq ? `(call ${id}, [s${fromSeq}])` : `(call ${id}, [s${fromSeq}] to [s${toSeq}])`;

interface CallRecapTokenOptions {
  readonly callId: string;
  readonly url: string;
}

const callRecapToken = ({ callId, url }: CallRecapTokenOptions) =>
  Option.liftPredicate(
    externalReferenceToken({
      provider: "reintersect",
      identifier: `call:${callId}`,
      url,
      title: null,
    }),
    (token) => token.length > 0,
  );

const quoteSourceToken = (attrs: JSONContent["attrs"]) =>
  Either.getRight(decodeQuoteAttrs(attrs)).pipe(
    Option.flatMap(({ source }) =>
      Match.value(source).pipe(
        Match.when({ kind: "post" }, ({ id }) =>
          Option.fromNullable(serializeAgentMention({ itemType: "post", id })),
        ),
        Match.when({ kind: "reply" }, () => Option.none()),
        Match.when({ kind: "video" }, ({ id, timeMs, label }) =>
          Option.some(videoMomentToken({ assetId: id, timeMs, label })),
        ),
        Match.when({ kind: "call" }, (call) => Option.some(callSegmentsToken(call))),
        Match.when({ kind: "callMessage" }, ({ id, callId, postId, teamSlug }) =>
          callRecapToken({
            callId,
            url: getCallRecapPermalink({ origin: appUrl, callId, postId, teamSlug, message: id }),
          }),
        ),
        Match.when({ kind: "callSummary" }, ({ id, postId, teamSlug, target }) =>
          callRecapToken({
            callId: id,
            url: getCallRecapPermalink({
              origin: appUrl,
              callId: id,
              postId,
              teamSlug,
              item: encodeCallSummaryTargetParam(target),
            }),
          }),
        ),
        Match.exhaustive,
      ),
    ),
  );

const quoteToMarkdown = (node: JSONContent, voiceMemos: VoiceMemoTexts) => {
  const caption = [quoteCaption(node.attrs), ...Option.toArray(quoteSourceToken(node.attrs))];
  const body = (node.content ?? [])
    .map((block) => blockToMarkdown(block, voiceMemos))
    .filter((block) => block.trim().length > 0)
    .join(BLOCK_SEPARATOR);
  const bodyLines = body.length === 0 ? [] : body.split("\n");

  return [caption.join(" "), ...bodyLines]
    .map((line) => (line.length === 0 ? QUOTE_BLANK_LINE : `${QUOTE_LINE_PREFIX}${line}`))
    .join("\n");
};

const BLOCK_ATOM_TOKENS = HashMap.fromIterable<string | undefined, (attrs: unknown) => string>([
  ["referenceBlock", externalReferenceToken],
  ["video", videoToken],
  ["image", imageToken],
  ["file", fileToken],
  ["poll", pollToMarkdown],
  [AGENT_BLOCK, agentBlockToken],
  [INTEGRATION_BLOCK, integrationBlockToMarkdown],
]);

const blockToMarkdown = (node: JSONContent, voiceMemos: VoiceMemoTexts): string => {
  if (isQuoteNode(node)) return quoteToMarkdown(node, voiceMemos);
  if (node.type === "bulletList" || node.type === "orderedList") {
    return listToMarkdown(node, voiceMemos);
  }
  if (node.type === "paragraph") return paragraphToMarkdown(node);
  if (isTable(node)) return tableToMarkdown(node, paragraphToMarkdown);
  if (node.type === VOICE_MEMO) return voiceMemoToMarkdown(node.attrs, voiceMemos);

  const atomToken = HashMap.get(BLOCK_ATOM_TOKENS, node.type);
  if (Option.isSome(atomToken)) return atomToken.value(node.attrs);

  if (
    node.type === "text" ||
    node.type === "mention" ||
    node.type === "emoji" ||
    node.type === "customEmoji" ||
    node.type === "externalReference" ||
    node.type === "videoMoment"
  ) {
    return inlineToMarkdown(node);
  }

  return (node.content ?? [])
    .map((child) => blockToMarkdown(child, voiceMemos))
    .join(BLOCK_SEPARATOR);
};

export interface AgentDocToMarkdownOptions {
  readonly voiceMemos?: VoiceMemoTexts;
}

export const agentDocToMarkdown = (
  doc: JSONContent,
  { voiceMemos = HashMap.empty() }: AgentDocToMarkdownOptions = {},
): string =>
  (doc.content ?? [])
    .map((block) => blockToMarkdown(block, voiceMemos))
    .filter((block) => block.trim().length > 0)
    .join(BLOCK_SEPARATOR)
    .trim();
