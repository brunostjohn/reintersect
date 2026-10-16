import type { SlackPiece } from "./pieces.ts";
import type { SlackBlock, SlackCard, SlackRichTextElement } from "./types.ts";
import { Array, HashSet, Option, String } from "effect";
import { elementsMrkdwn } from "./fallback.ts";
import { textElement } from "./inline.ts";
import { richSection, richTextBlock } from "./kit.ts";
import {
  blockLength,
  blocksLength,
  clipBlock,
  SLACK_MAX_BLOCKS,
  SLACK_MAX_CARDS,
  SLACK_MAX_TEXT_CHARS,
} from "./limits.ts";
import { SlackPiece as Piece } from "./pieces.ts";

const CONTENT_MAX_BLOCKS = SLACK_MAX_BLOCKS - 1;

const RESERVED_TEXT_BLOCKS = 1;

const PARAGRAPH_BREAK = "\n\n";

export interface SlackPlan {
  readonly blocks: ReadonlyArray<SlackBlock>;
  readonly run: ReadonlyArray<SlackRichTextElement>;
  readonly fallback: ReadonlyArray<string>;
  readonly chars: number;
  readonly cards: number;
  readonly seen: HashSet.HashSet<string>;
  readonly tableUsed: boolean;
  readonly truncated: boolean;
  readonly whyDropped: boolean;
  readonly unsupported: ReadonlyArray<string>;
}

export const EMPTY_PLAN: SlackPlan = {
  blocks: [],
  run: [],
  fallback: [],
  chars: 0,
  cards: 0,
  seen: HashSet.empty(),
  tableUsed: false,
  truncated: false,
  whyDropped: false,
  unsupported: [],
};

const mergeRun = (
  run: ReadonlyArray<SlackRichTextElement>,
  next: ReadonlyArray<SlackRichTextElement>,
): ReadonlyArray<SlackRichTextElement> =>
  Option.match(Option.all([Array.last(run), Array.head(next)]), {
    onNone: () => [...run, ...next],
    onSome: ([last, first]) =>
      last.type === "rich_text_section" && first.type === "rich_text_section"
        ? [
            ...Array.dropRight(run, 1),
            richSection([...last.elements, textElement(PARAGRAPH_BREAK), ...first.elements]),
            ...Array.drop(next, 1),
          ]
        : [...run, ...next],
  });

const runLength = (run: ReadonlyArray<SlackRichTextElement>) =>
  Array.isNonEmptyReadonlyArray(run) ? blockLength(richTextBlock(run)) : 0;

const withFallback = (plan: SlackPlan, line: string) =>
  String.isNonEmpty(line) ? [...plan.fallback, line] : plan.fallback;

export const flushPlan = (plan: SlackPlan): SlackPlan => {
  if (!Array.isNonEmptyReadonlyArray(plan.run)) return plan;
  if (plan.blocks.length >= CONTENT_MAX_BLOCKS) return { ...plan, run: [], truncated: true };

  const block = richTextBlock(plan.run);
  const length = blockLength(block);
  const fits = plan.chars + length <= SLACK_MAX_TEXT_CHARS;
  const kept = fits ? block : clipBlock(block, SLACK_MAX_TEXT_CHARS - plan.chars);
  const shown = Array.isNonEmptyReadonlyArray(kept.elements) ? [kept] : [];

  return {
    ...plan,
    blocks: [...plan.blocks, ...shown],
    run: [],
    fallback: withFallback(plan, elementsMrkdwn(kept.elements)),
    chars: fits ? plan.chars + length : SLACK_MAX_TEXT_CHARS,
    truncated: !fits,
  };
};

const fits = (plan: SlackPlan, blocks: ReadonlyArray<SlackBlock>) =>
  plan.blocks.length +
    (Array.isNonEmptyReadonlyArray(plan.run) ? 1 : 0) +
    blocks.length +
    RESERVED_TEXT_BLOCKS <=
    CONTENT_MAX_BLOCKS &&
  plan.chars + runLength(plan.run) + blocksLength(blocks) <= SLACK_MAX_TEXT_CHARS;

interface EmitOptions {
  readonly plan: SlackPlan;
  readonly blocks: ReadonlyArray<SlackBlock>;
  readonly fallback: string;
}

const emit = ({ plan, blocks, fallback }: EmitOptions): SlackPlan => {
  const flushed = flushPlan(plan);

  return flushed.truncated
    ? flushed
    : {
        ...flushed,
        blocks: [...flushed.blocks, ...blocks],
        fallback: withFallback(flushed, fallback),
        chars: flushed.chars + blocksLength(blocks),
      };
};

const appendRun = (plan: SlackPlan, elements: ReadonlyArray<SlackRichTextElement>) => ({
  ...plan,
  run: mergeRun(plan.run, elements),
});

const placeCard = (plan: SlackPlan, card: SlackCard): SlackPlan => {
  const expandable =
    plan.cards < SLACK_MAX_CARDS && !Option.exists(card.key, (key) => HashSet.has(plan.seen, key));
  const full = [...card.blocks, ...Option.toArray(card.why)];
  const counted = (next: SlackPlan) => ({
    ...next,
    cards: next.cards + 1,
    seen: Option.match(card.key, {
      onNone: () => next.seen,
      onSome: (key) => HashSet.add(next.seen, key),
    }),
  });

  if (expandable && fits(plan, full)) {
    return counted(emit({ plan, blocks: full, fallback: card.fallback }));
  }

  if (expandable && Option.isSome(card.why) && fits(plan, card.blocks)) {
    return {
      ...counted(emit({ plan, blocks: card.blocks, fallback: card.fallback })),
      whyDropped: true,
    };
  }

  return appendRun(plan, card.collapsed);
};

export const placePiece = (plan: SlackPlan, piece: SlackPiece): SlackPlan =>
  plan.truncated
    ? plan
    : Piece.$match(piece, {
        Text: ({ elements, unsupported }) => ({
          ...appendRun(plan, elements),
          unsupported: [...plan.unsupported, ...unsupported],
        }),
        Card: ({ card, unsupported }) => ({
          ...placeCard(plan, card),
          unsupported: [...plan.unsupported, ...unsupported],
        }),
        Table: ({ native, elements, unsupported }) =>
          Option.match(
            Option.filter(native, (table) => !plan.tableUsed && fits(plan, [table])),
            {
              onNone: () => ({
                ...appendRun(plan, elements),
                unsupported: [...plan.unsupported, ...unsupported],
              }),
              onSome: (table) => ({
                ...emit({ plan, blocks: [table], fallback: elementsMrkdwn(elements) }),
                tableUsed: true,
              }),
            },
          ),
        Block: ({ block, collapsed }) =>
          fits(plan, [block])
            ? emit({ plan, blocks: [block], fallback: "" })
            : appendRun(plan, collapsed),
      });
