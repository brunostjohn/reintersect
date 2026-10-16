import type { JSONContent } from "@tiptap/core";
import type { MentionAttrs } from "#isomorphic/index.ts";
import type {
  SlackContextBlock,
  SlackRenderContext,
  SlackRendering,
  SlackRenderResources,
  TiptapToSlackOptions,
} from "./types.ts";
import { Array, Option, pipe } from "effect";
import { flattenInline } from "./blocks.ts";
import { slackGlyphResolver } from "./glyphs.ts";
import { textElement, withBold } from "./inline.ts";
import { richSection, richTextBlock } from "./kit.ts";
import { clipEscapedMrkdwn, SLACK_FALLBACK_TEXT_CHARS } from "./limits.ts";
import { mrkdwnLink } from "./mrkdwn.ts";
import { nodePiece, SlackPiece } from "./pieces.ts";
import { EMPTY_PLAN, flushPlan, placePiece } from "./plan.ts";

const EMPTY_TEXT = "(empty)";

const AT_MENTION_TYPES: ReadonlyArray<string> = ["person", "reintersect", "app"];

export const EMPTY_SLACK_RESOURCES: SlackRenderResources = {
  references: {},
  decisions: {},
  calls: {},
  quotes: {},
  files: {},
};

const defaultMentionLabel = ({ itemType, text }: MentionAttrs) =>
  Array.contains(AT_MENTION_TYPES, itemType) ? `@${text ?? ""}` : (text ?? "");

const noSlackUser = () => Option.none<string>();

const titlePiece = (title: JSONContent | undefined, context: SlackRenderContext) =>
  pipe(
    Option.fromNullable(title),
    Option.map((doc) => flattenInline(doc.content, context)),
    Option.match({
      onNone: () => SlackPiece.Text({ elements: [], unsupported: [] }),
      onSome: (inline) =>
        SlackPiece.Text({
          elements: Array.isNonEmptyReadonlyArray(inline.items)
            ? [richSection(Array.map(inline.items, withBold))]
            : [],
          unsupported: inline.unsupported,
        }),
    }),
  );

const footerBlock = (viewUrl: string, lossy: boolean): SlackContextBlock => ({
  type: "context",
  elements: [
    {
      type: "mrkdwn",
      text: lossy
        ? `Some of this only renders in Reintersect · ${mrkdwnLink(viewUrl, "View in full")}`
        : mrkdwnLink(viewUrl, "View in full on Reintersect"),
    },
  ],
});

export const tiptapToSlack = ({
  content,
  title,
  viewUrl,
  mentionLabel = defaultMentionLabel,
  mentionUser = noSlackUser,
  resources = EMPTY_SLACK_RESOURCES,
  glyphBaseUrl,
  safeBlocks = false,
}: TiptapToSlackOptions): SlackRendering => {
  const context: SlackRenderContext = {
    viewUrl,
    mentionLabel,
    mentionUser,
    resources,
    glyph: slackGlyphResolver({ baseUrl: glyphBaseUrl, images: !safeBlocks }),
    safeBlocks,
  };
  const pieces = [
    titlePiece(title, context),
    ...Array.map(content.content ?? [], (node) => nodePiece(node, context)),
  ];
  const plan = flushPlan(Array.reduce(pieces, EMPTY_PLAN, placePiece));
  const blocks = Array.isNonEmptyReadonlyArray(plan.blocks)
    ? plan.blocks
    : [richTextBlock([richSection([textElement(EMPTY_TEXT)])])];
  const unsupportedNodes = Array.dedupe(plan.unsupported);
  const fallback = Array.isNonEmptyReadonlyArray(plan.fallback)
    ? Array.join(plan.fallback, "\n")
    : EMPTY_TEXT;

  return {
    text: clipEscapedMrkdwn(fallback, SLACK_FALLBACK_TEXT_CHARS),
    blocks: [
      ...blocks,
      footerBlock(
        viewUrl,
        plan.truncated || plan.whyDropped || Array.isNonEmptyReadonlyArray(unsupportedNodes),
      ),
    ],
    truncated: plan.truncated,
    unsupportedNodes,
  };
};
