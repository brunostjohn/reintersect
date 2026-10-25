import type { JSONContent } from "@tiptap/core";
import type { RenderContext } from "./types.ts";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import {
  AGENT_BLOCK,
  INTEGRATION_BLOCK,
  QUOTE_NODE_TYPE,
  tableToMarkdown,
  VOICE_MEMO,
} from "#isomorphic/index.ts";
import { fileTag, imageTag, videoTag, voiceMemoBlock } from "./assets.ts";
import { agentBlockTag, appBlockTag, pollTag } from "./atoms.ts";
import { isInlineNode, renderInline } from "./inline.ts";
import { QUOTE_CLOSE_TAG, quoteOpenTag } from "./quote.ts";
import { referenceTag } from "./references.ts";
import { BLOCK_SEPARATOR, userText } from "./tags.ts";

const BULLET_MARKER = "- ";

const BLOCKQUOTE_LINE_PREFIX = "> ";

const BLOCKQUOTE_BLANK_LINE = ">";

const HORIZONTAL_RULE = "---";

const CODE_FENCE_MIN_LENGTH = 3;

const MAX_HEADING_LEVEL = 6;

const HeadingAttrs = Schema.Struct({ level: Schema.Int });

const CodeBlockAttrs = Schema.Struct({ language: Schema.String });

const OrderedListAttrs = Schema.Struct({ start: Schema.Int });

export const renderBlocks = (blocks: ReadonlyArray<JSONContent>, ctx: RenderContext) =>
  pipe(
    blocks,
    Array.map((block) => renderBlock(block, ctx)),
    Array.filter((block) => String.isNonEmpty(String.trim(block))),
    Array.join(BLOCK_SEPARATOR),
  );

const heading = (node: JSONContent, ctx: RenderContext) => {
  const text = renderInline(node.content ?? [], ctx);
  const level = Option.match(Schema.decodeUnknownOption(HeadingAttrs)(node.attrs), {
    onNone: () => 1,
    onSome: (attrs) => Math.min(Math.max(attrs.level, 1), MAX_HEADING_LEVEL),
  });

  return String.isEmpty(String.trim(text)) ? "" : `${"#".repeat(level)} ${text}`;
};

export const codeText = (node: JSONContent) =>
  Array.join(
    Array.map(node.content ?? [], (child) => child.text ?? ""),
    "",
  );

const codeFence = (code: string) => {
  const longestRun = Math.max(0, ...Array.map(code.match(/`+/gu) ?? [], (run) => run.length));

  return "`".repeat(Math.max(CODE_FENCE_MIN_LENGTH, longestRun + 1));
};

const codeBlock = (node: JSONContent, ctx: RenderContext) => {
  const code = userText(ctx, codeText(node));
  const language = Option.match(Schema.decodeUnknownOption(CodeBlockAttrs)(node.attrs), {
    onNone: () => "",
    onSome: (attrs) => attrs.language.trim(),
  });
  const fence = codeFence(code);

  return String.isEmpty(String.trim(code)) ? "" : `${fence}${language}\n${code}\n${fence}`;
};

const blockquote = (node: JSONContent, ctx: RenderContext) =>
  pipe(
    renderBlocks(node.content ?? [], ctx),
    Option.liftPredicate(String.isNonEmpty),
    Option.map((body) =>
      Array.join(
        Array.map(body.split("\n"), (line) =>
          line.length === 0 ? BLOCKQUOTE_BLANK_LINE : `${BLOCKQUOTE_LINE_PREFIX}${line}`,
        ),
        "\n",
      ),
    ),
    Option.getOrElse(() => ""),
  );

const quote = (node: JSONContent, ctx: RenderContext) =>
  Array.join(
    Array.filter(
      [
        quoteOpenTag(node.attrs, ctx),
        renderBlocks(node.content ?? [], { ...ctx, inQuote: true }),
        QUOTE_CLOSE_TAG,
      ],
      String.isNonEmpty,
    ),
    "\n",
  );

const isTable = (node: JSONContent) => node.type === "table";

const prefixFirstLine = (value: string, marker: string) => {
  const [first = "", ...rest] = value.split("\n");
  const continuation = " ".repeat(marker.length);

  return Array.join(
    [
      `${marker}${first}`,
      ...Array.map(rest, (line) => (line.length === 0 ? line : `${continuation}${line}`)),
    ],
    "\n",
  );
};

const listItemBody = (blocks: ReadonlyArray<JSONContent>, ctx: RenderContext) =>
  Array.join(
    Array.map(blocks, (block, index) =>
      Option.match(Array.get(blocks, index - 1), {
        onNone: () => renderBlock(block, ctx),
        onSome: (previous) =>
          `${isTable(previous) || isTable(block) ? BLOCK_SEPARATOR : "\n"}${renderBlock(block, ctx)}`,
      }),
    ),
    "",
  );

const list = (node: JSONContent, ctx: RenderContext) => {
  const start = Option.match(Schema.decodeUnknownOption(OrderedListAttrs)(node.attrs), {
    onNone: () => 1,
    onSome: (attrs) => attrs.start,
  });

  return Array.join(
    Array.map(node.content ?? [], (item, index) =>
      prefixFirstLine(
        listItemBody(item.content ?? [], ctx),
        node.type === "orderedList" ? `${start + index}. ` : BULLET_MARKER,
      ),
    ),
    "\n",
  );
};

const table = (node: JSONContent, ctx: RenderContext) =>
  tableToMarkdown(node, (paragraph) => renderInline(paragraph.content ?? [], ctx));

const unknownBlock = (node: JSONContent, ctx: RenderContext) => {
  const children = node.content ?? [];

  return Array.every(children, isInlineNode)
    ? renderInline(children, ctx)
    : renderBlocks(children, ctx);
};

export const renderBlock = (node: JSONContent, ctx: RenderContext): string =>
  Match.value(node.type ?? "").pipe(
    Match.when("paragraph", () => renderInline(node.content ?? [], ctx)),
    Match.when("heading", () => heading(node, ctx)),
    Match.when("codeBlock", () => codeBlock(node, ctx)),
    Match.when("blockquote", () => blockquote(node, ctx)),
    Match.when(QUOTE_NODE_TYPE, () => quote(node, ctx)),
    Match.whenOr("bulletList", "orderedList", () => list(node, ctx)),
    Match.when("table", () => table(node, ctx)),
    Match.when("horizontalRule", () => HORIZONTAL_RULE),
    Match.when("referenceBlock", () => referenceTag(node.attrs, ctx)),
    Match.when("image", () => imageTag(node.attrs, ctx)),
    Match.when("video", () => videoTag(node.attrs, ctx)),
    Match.when("file", () => fileTag(node.attrs, ctx)),
    Match.when(VOICE_MEMO, () => voiceMemoBlock(node.attrs, ctx)),
    Match.when("poll", () => pollTag(node.attrs, ctx)),
    Match.when(AGENT_BLOCK, () => agentBlockTag(node.attrs, ctx)),
    Match.when(INTEGRATION_BLOCK, () => appBlockTag(node.attrs, ctx)),
    Match.when(
      () => isInlineNode(node),
      () => renderInline([node], ctx),
    ),
    Match.orElse(() => unknownBlock(node, ctx)),
  );
