import type { JSONContent } from "@tiptap/core";
import {
  type EmbedTarget,
  embedAspectRatio,
  embedFixedHeight,
  parseEmbedUrl,
} from "@reintersect/effect/schema/embeds";
import { filePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import { Either, Match, Option, Predicate, Schema } from "effect";
import {
  AGENT_BLOCK,
  type AgentBlockKind,
  decodeAgentBlockAttrs,
} from "#isomorphic/agentBlock/attrs.ts";
import { CODE_BLOCK_COLLAPSE_LINES } from "#isomorphic/codeBlock/languages.ts";
import { INTEGRATION_BLOCK } from "#isomorphic/integrationBlock/attrs.ts";
import { PollAttrsSchema } from "#isomorphic/poll/attrs.ts";
import {
  parseAspectRatio,
  VIDEO_MAX_HEIGHT,
  VIDEO_MAX_WIDTH,
  VIDEO_TRANSCRIPT_ROW_HEIGHT,
} from "#isomorphic/video/attrs.ts";
import {
  getPreferredImageDimensions,
  MAX_IMAGE_HEIGHT,
  MIN_IMAGE_HEIGHT,
  MIN_IMAGE_WIDTH,
} from "./nodes";

export interface ContentHeightRegime {
  /** Usable text width of the well, in px. Drives characters-per-line. */
  widthPx: number;
  /** Average glyph advance as a fraction of font size. */
  charAdvance: number;
  headingFontSizes: readonly [number, number, number];
  videoMaxHeightPx?: number;
}

/** Measured from tiptap.css at the default (non-compact) preset with a 16px base. */
const BODY_LINE_HEIGHT = 26.4;
const PARAGRAPH_GAP = 12;
const HEADING_GAP_BEFORE = 24;
const HEADING_GAP_AFTER = 12;
const HEADING_LEADING = 1.2;
const LIST_GAP = 16;
const LIST_ITEM_GAP = 6;
const BLOCKQUOTE_GAP = 16;
const CODE_LINE_HEIGHT = 22.4;
const CODE_PADDING = 34;
const CODE_MAX_HEIGHT = 480;
const CODE_BLOCK_GAP = 32;
const HORIZONTAL_RULE_HEIGHT = 49;
const FILE_CARD_HEIGHT = 72;
const DOCUMENT_CARD_HEIGHT = 343;
const PRESENTATION_CARD_HEIGHT = 297;
const TEXT_PREVIEW_LINE_HEIGHT = 22.4;
const TEXT_PREVIEW_PADDING = 34;
const TEXT_PREVIEW_BYTES_PER_LINE = 60;
const TEXT_PREVIEW_MAX_HEIGHT = 480;
const AUDIO_CARD_HEIGHT = 104;
const FONT_CARD_HEIGHT = 192;
const IMAGE_FILE_CARD_HEIGHT = 320;
const TABLE_HEADER_ROW_HEIGHT = 44;
const TABLE_BODY_ROW_HEIGHT = 37;
const TABLE_FRAME_HEIGHT = 8;
export const REFERENCE_BLOCK_HEIGHT = 132;
export const INTEGRATION_BLOCK_HEIGHT = 160;
const EMBED_BLOCK_MARGIN = 24;
const EMBED_LANDSCAPE_ASPECT_RATIO = 16 / 9;
const EMBED_PORTRAIT_MAX_HEIGHT = 520;
const X_EMBED_HEIGHT = 420;
const INSTAGRAM_EMBED_HEIGHT = 640;
export const AGENT_BLOCK_BODY_HEIGHT = {
  run: 72,
  decision: 168,
  chat: 136,
} satisfies Record<AgentBlockKind, number>;
export const AGENT_BLOCK_GAP = 12;
const BASE_FONT_SIZE = 16;

export const DESKTOP_REGIME: ContentHeightRegime = {
  widthPx: 862,
  charAdvance: 0.5,
  headingFontSizes: [24, 20, 18],
};

export const PHONE_REGIME: ContentHeightRegime = {
  widthPx: 311,
  charAdvance: 0.5,
  headingFontSizes: [20, 18, 16],
};

const textLength = (node: JSONContent | undefined): number => {
  if (!node) return 0;
  if (typeof node.text === "string") return node.text.length;
  if (node.type === "mention") return String(node.attrs?.text ?? node.attrs?.id ?? "").length + 3;
  if (node.type === "emoji" || node.type === "customEmoji") return 2;

  return (node.content ?? []).reduce((total, child) => total + textLength(child), 0);
};

const lineCount = (node: JSONContent, regime: ContentHeightRegime, fontSize: number) => {
  const charsPerLine = Math.max(1, Math.floor(regime.widthPx / (fontSize * regime.charAdvance)));

  return Math.max(1, Math.ceil(textLength(node) / charsPerLine));
};

const textPreviewHeight = (lines: number) =>
  Math.min(
    Math.max(1, lines) * TEXT_PREVIEW_LINE_HEIGHT + TEXT_PREVIEW_PADDING,
    TEXT_PREVIEW_MAX_HEIGHT,
  );

const storedPreview = (node: JSONContent) =>
  Option.liftPredicate(node.attrs?.preview, Predicate.isString);

const textFileHeight = (node: JSONContent) =>
  storedPreview(node).pipe(
    Option.map((preview) => Math.min(preview.split("\n").length, CODE_BLOCK_COLLAPSE_LINES)),
    Option.getOrElse(() =>
      Math.ceil((Number(node.attrs?.size) || 0) / TEXT_PREVIEW_BYTES_PER_LINE),
    ),
    textPreviewHeight,
  );

const fileHeight = (node: JSONContent) =>
  Match.value(
    filePreviewKind({
      fileName: String(node.attrs?.title ?? ""),
      mimeType: String(node.attrs?.type ?? ""),
    }),
  ).pipe(
    Match.when(Match.is("pdf", "document", "spreadsheet", "iwork"), () => DOCUMENT_CARD_HEIGHT),
    Match.when("presentation", () => PRESENTATION_CARD_HEIGHT),
    Match.when("text", () => textFileHeight(node)),
    Match.when("other", () =>
      Option.match(storedPreview(node), {
        onNone: () => FILE_CARD_HEIGHT,
        onSome: () => textFileHeight(node),
      }),
    ),
    Match.when("audio", () => AUDIO_CARD_HEIGHT),
    Match.when("font", () => FONT_CARD_HEIGHT),
    Match.when("image", () => IMAGE_FILE_CARD_HEIGHT),
    Match.orElse(() => FILE_CARD_HEIGHT),
  );

const agentBlockBodyHeight = (node: JSONContent) =>
  Either.match(decodeAgentBlockAttrs(node.attrs), {
    onLeft: () => AGENT_BLOCK_BODY_HEIGHT.run,
    onRight: ({ kind }) => AGENT_BLOCK_BODY_HEIGHT[kind],
  });

const tableHeight = (node: JSONContent) =>
  TABLE_HEADER_ROW_HEIGHT +
  Math.max(0, (node.content?.length ?? 0) - 1) * TABLE_BODY_ROW_HEIGHT +
  TABLE_FRAME_HEIGHT;

const codeBlockHeight = (node: JSONContent) => {
  const source = node.content?.[0]?.text ?? "";
  const lines = source.length === 0 ? 1 : source.split("\n").length;

  return Math.min(lines * CODE_LINE_HEIGHT + CODE_PADDING, CODE_MAX_HEIGHT) + CODE_BLOCK_GAP;
};

const embedVideoHeight = (target: EmbedTarget, widthPx: number) => {
  const aspectRatio = embedAspectRatio(target) ?? EMBED_LANDSCAPE_ASPECT_RATIO;
  const height = widthPx / aspectRatio;

  return aspectRatio < 1 ? Math.min(height, EMBED_PORTRAIT_MAX_HEIGHT) : height;
};

const embedHeight = (target: EmbedTarget, widthPx: number) =>
  Option.fromNullable(embedFixedHeight(target)).pipe(
    Option.getOrElse(() =>
      Match.value(target).pipe(
        Match.tag("x", () => X_EMBED_HEIGHT),
        Match.tag("instagram", () => INSTAGRAM_EMBED_HEIGHT),
        Match.orElse((video) => embedVideoHeight(video, widthPx)),
      ),
    ),
  );

const referenceBlockHeight = (node: JSONContent, regime: ContentHeightRegime) =>
  Option.liftPredicate(node.attrs?.url, Predicate.isString).pipe(
    Option.filter(() => node.attrs?.provider === "web"),
    Option.flatMap(parseEmbedUrl),
    Option.match({
      onNone: () => REFERENCE_BLOCK_HEIGHT,
      onSome: (target) => embedHeight(target, regime.widthPx) + EMBED_BLOCK_MARGIN,
    }),
  );

const listHeight = (node: JSONContent, regime: ContentHeightRegime): number => {
  const items = node.content ?? [];
  const itemsHeight = items.reduce(
    (total, item) =>
      total +
      (item.content ?? []).reduce(
        (inner, child) => inner + estimateBlockHeight(child, regime, { first: true }),
        0,
      ),
    0,
  );

  return LIST_GAP * 2 + itemsHeight + Math.max(0, items.length - 1) * LIST_ITEM_GAP;
};

export const estimateBlockHeight = (
  node: JSONContent,
  regime: ContentHeightRegime = DESKTOP_REGIME,
  { first = false }: { first?: boolean } = {},
): number => {
  switch (node.type) {
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level ?? 1)));
      const fontSize = regime.headingFontSizes[level - 1] ?? BASE_FONT_SIZE;
      const lines = lineCount(node, regime, fontSize);

      return (
        lines * fontSize * HEADING_LEADING + HEADING_GAP_AFTER + (first ? 0 : HEADING_GAP_BEFORE)
      );
    }
    case "bulletList":
    case "orderedList":
      return listHeight(node, regime);
    case "blockquote":
      return (
        BLOCKQUOTE_GAP * 2 +
        (node.content ?? []).reduce(
          (total, child) => total + estimateBlockHeight(child, regime, { first: true }),
          0,
        )
      );
    case "codeBlock":
      return codeBlockHeight(node);
    case "horizontalRule":
      return HORIZONTAL_RULE_HEIGHT;
    case "file":
      return fileHeight(node);
    case "filePlaceholder":
      return FILE_CARD_HEIGHT;
    case "referenceBlock":
      return referenceBlockHeight(node, regime);
    case "table":
      return tableHeight(node);
    case AGENT_BLOCK:
      return agentBlockBodyHeight(node) + (first ? 0 : AGENT_BLOCK_GAP);
    case INTEGRATION_BLOCK:
      return INTEGRATION_BLOCK_HEIGHT;
    case "poll":
      return Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs), {
        onNone: () => 180,
        onSome: ({ question, options }) => {
          const charsPerLine = Math.max(1, Math.floor((regime.widthPx - 48) / 8));
          const questionHeight = Math.max(1, Math.ceil(question.length / charsPerLine)) * 24;
          const optionsHeight = options.reduce(
            (total, { label }) =>
              total + Math.max(1, Math.ceil(label.length / charsPerLine)) * 22 + 20,
            0,
          );

          return 72 + questionHeight + optionsHeight;
        },
      });
    case "image":
    case "imagePlaceholder": {
      const width = Math.round(Number(node.attrs?.width)) || MIN_IMAGE_WIDTH;
      const height = Math.round(Number(node.attrs?.height)) || MIN_IMAGE_HEIGHT;
      const layout = getPreferredImageDimensions({ width, height });
      const renderedWidth = Math.min(layout.preferredWidth, regime.widthPx);

      return Math.min(renderedWidth / layout.aspectRatio, MAX_IMAGE_HEIGHT);
    }
    case "video":
    case "videoPlaceholder": {
      const aspectRatio = parseAspectRatio(node.attrs?.aspectRatio ?? null);
      const renderedWidth = Math.min(
        regime.widthPx,
        VIDEO_MAX_WIDTH,
        (regime.videoMaxHeightPx ?? VIDEO_MAX_HEIGHT) * aspectRatio,
      );

      return renderedWidth / aspectRatio + VIDEO_TRANSCRIPT_ROW_HEIGHT + PARAGRAPH_GAP;
    }
    default:
      return (
        lineCount(node, regime, BASE_FONT_SIZE) * BODY_LINE_HEIGHT + (first ? 0 : PARAGRAPH_GAP)
      );
  }
};

/**
 * Blocks are admitted until the estimate passes this multiple of the budget. Estimator error is
 * asymmetric: keeping too much is invisible because the caller clips, while keeping too little
 * leaves a visible gap under the last block. Overshooting absorbs over-estimation without ever
 * costing more than one extra block.
 */
const FILL_SAFETY = 1.35;

/**
 * Trims top-level blocks to more than fill a pixel budget, so the caller's clip and fade always
 * have something to bite into.
 */
export const takeBlocksWithinHeight = (
  content: JSONContent | null | undefined,
  budgetPx: number,
  regime: ContentHeightRegime = DESKTOP_REGIME,
) => {
  const blocks = content?.content;
  if (!(content && blocks?.length)) return content;

  const target = budgetPx * FILL_SAFETY;
  const kept: JSONContent[] = [];
  const used = { height: 0 };

  for (const block of blocks) {
    kept.push(block);
    used.height += estimateBlockHeight(block, regime, { first: kept.length === 1 });

    if (used.height >= target) break;
  }

  if (kept.length === blocks.length) return content;

  return { ...content, content: kept };
};
