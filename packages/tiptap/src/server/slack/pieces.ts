import type { JSONContent } from "@tiptap/core";
import type { MediaNodeOptions } from "./mediaCards.ts";
import type {
  Rendered,
  SlackBlock,
  SlackCard,
  SlackRenderContext,
  SlackRichTextElement,
  SlackTableBlock,
} from "./types.ts";
import { Array, Data, Match, Option } from "effect";
import { INTEGRATION_BLOCK } from "#isomorphic/index.ts";
import { captionedQuote, collapsedElements, textElements } from "./blocks.ts";
import { textElement } from "./inline.ts";
import { integrationBlockCard } from "./integrationBlockCard.ts";
import { richSection } from "./kit.ts";
import { mediaCard, mediaFallbackLine } from "./mediaCards.ts";
import { nativeTable } from "./nativeTable.ts";
import { pollCard } from "./pollCard.ts";
import { noticeCard, quoteNodeCard } from "./quoteCards.ts";
import { referenceCard } from "./referenceCards.ts";
import { referenceTargetOf } from "./referenceTarget.ts";
import { tableElements } from "./table.ts";

const HORIZONTAL_RULE_TEXT = "···";

const DROPPED_NODES: ReadonlyArray<string> = [
  "imagePlaceholder",
  "filePlaceholder",
  "videoPlaceholder",
  "agentBlock",
];

export type SlackPiece = Data.TaggedEnum<{
  Text: {
    readonly elements: ReadonlyArray<SlackRichTextElement>;
    readonly unsupported: ReadonlyArray<string>;
  };
  Card: { readonly card: SlackCard; readonly unsupported: ReadonlyArray<string> };
  Table: {
    readonly native: Option.Option<SlackTableBlock>;
    readonly elements: ReadonlyArray<SlackRichTextElement>;
    readonly unsupported: ReadonlyArray<string>;
  };
  Block: {
    readonly block: SlackBlock;
    readonly collapsed: ReadonlyArray<SlackRichTextElement>;
  };
}>;

export const SlackPiece = Data.taggedEnum<SlackPiece>();

const textPiece = ({ items, unsupported }: Rendered<SlackRichTextElement>) =>
  SlackPiece.Text({ elements: items, unsupported });

const cardOr = (card: Option.Option<SlackCard>, otherwise: () => SlackPiece) =>
  Option.match(card, {
    onNone: otherwise,
    onSome: (found) => SlackPiece.Card({ card: found, unsupported: [] }),
  });

const mediaPiece = (options: MediaNodeOptions) =>
  cardOr(mediaCard(options), () =>
    SlackPiece.Text({ elements: mediaFallbackLine(options), unsupported: [] }),
  );

export const nodePiece = (node: JSONContent, context: SlackRenderContext): SlackPiece =>
  Match.value(node.type ?? "unknown").pipe(
    Match.when(
      (type) => Array.contains(DROPPED_NODES, type),
      () => SlackPiece.Text({ elements: [], unsupported: [] }),
    ),
    Match.when("referenceBlock", (type) =>
      Option.match(referenceTargetOf(node), {
        onNone: () => textPiece(collapsedElements(type)),
        onSome: (target) =>
          SlackPiece.Card({ card: referenceCard(context, target), unsupported: [] }),
      }),
    ),
    Match.when("quote", () =>
      cardOr(quoteNodeCard(context, node), () => textPiece(captionedQuote(node, context))),
    ),
    Match.when("blockquote", () =>
      cardOr(noticeCard(context, node), () => textPiece(textElements(node, context))),
    ),
    Match.when("poll", (type) =>
      Option.match(pollCard(context, node), {
        onNone: () => textPiece(collapsedElements(type)),
        onSome: (card) => SlackPiece.Card({ card, unsupported: [type] }),
      }),
    ),
    Match.when(INTEGRATION_BLOCK, (type) =>
      cardOr(integrationBlockCard(context, node), () => textPiece(collapsedElements(type))),
    ),
    Match.when("table", () => {
      const text = tableElements(node);

      return SlackPiece.Table({
        native: context.safeBlocks ? Option.none() : nativeTable(node),
        elements: text.items,
        unsupported: text.unsupported,
      });
    }),
    Match.when("image", () => mediaPiece({ context, node, kind: "image" })),
    Match.when("file", () => mediaPiece({ context, node, kind: "file" })),
    Match.when("video", () => mediaPiece({ context, node, kind: "video" })),
    Match.when("horizontalRule", () =>
      SlackPiece.Block({
        block: { type: "divider" },
        collapsed: [richSection([textElement(HORIZONTAL_RULE_TEXT)])],
      }),
    ),
    Match.orElse(() => textPiece(textElements(node, context))),
  );
