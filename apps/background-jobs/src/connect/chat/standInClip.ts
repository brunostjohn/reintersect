import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Number, Option, Predicate, pipe } from "effect";
import { isNodeOf, linkedText } from "#connect/chat/standInNodes";

export const STAND_IN_CLIP_BUDGETS = {
  slack: 10_000,
  discord: 1300,
} as const satisfies Record<ConnectChatProvider, number>;

const CLIP_STEPS = [1, 0.75, 0.5, 0.25] as const;

const ELLIPSIS = "…";

const LINK_WEIGHT = 8;

const MENTION_WEIGHT = 24;

const ATOM_WEIGHT = 200;

const BLOCK_WEIGHT = 2;

const ATOMS: ReadonlyArray<string> = [
  "image",
  "file",
  "video",
  "referenceBlock",
  "externalReference",
  "poll",
  "videoMoment",
];

const TEXT_BLOCKS: ReadonlyArray<string> = ["paragraph", "heading"];

const CONTAINER_BLOCKS: ReadonlyArray<string> = [
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
];

const BEFORE_LAST_WHITESPACE = /^(.*)\s/su;

const THROUGH_LAST_SENTENCE = /^.*[.!?…]["'”’)\]]*(?=\s|$)/su;

const linkWeight = ({ marks }: JSONContent) =>
  pipe(
    Array.findFirst(marks ?? [], ({ type }) => type === "link"),
    Option.flatMapNullable(({ attrs }) => attrs?.href),
    Option.filter(Predicate.isString),
    Option.match({ onNone: () => 0, onSome: (href) => href.length + LINK_WEIGHT }),
  );

export const plainWeight = (node: JSONContent): number => {
  const inner = () => Number.sumAll(Array.map(node.content ?? [], plainWeight));

  return Match.value(node.type ?? "").pipe(
    Match.when("text", () => (node.text ?? "").length + linkWeight(node)),
    Match.when("hardBreak", () => 1),
    Match.when("mention", () => MENTION_WEIGHT),
    Match.when(isNodeOf(ATOMS), () => ATOM_WEIGHT + inner()),
    Match.orElse(() => BLOCK_WEIGHT + inner()),
  );
};

const wordCut = (text: string, room: number) =>
  text.length <= room
    ? text
    : (BEFORE_LAST_WHITESPACE.exec(text.slice(0, Math.max(room, 0) + 1))?.[1] ?? "").trimEnd();

interface Fit {
  readonly kept: ReadonlyArray<JSONContent>;
  readonly room: number;
  readonly cut: boolean;
}

const emptyFit = (room: number): Fit => ({ kept: [], room, cut: false });

const inlinePrefix = (nodes: ReadonlyArray<JSONContent>, room: number) =>
  Array.reduce(nodes, emptyFit(room), (fit, node) => {
    const weight = plainWeight(node);

    if (fit.cut) return fit;
    if (weight <= fit.room) return { ...fit, kept: [...fit.kept, node], room: fit.room - weight };

    const text = node.type === "text" ? wordCut(node.text ?? "", fit.room - linkWeight(node)) : "";

    return {
      kept: text.length > 0 ? [...fit.kept, { ...node, text }] : fit.kept,
      room: 0,
      cut: true,
    };
  }).kept;

const sentenceEnd = ({ type, text }: JSONContent) =>
  type === "text"
    ? Option.fromNullable(THROUGH_LAST_SENTENCE.exec(text ?? "")?.[0])
    : Option.none<string>();

const throughLastSentence = (nodes: ReadonlyArray<JSONContent>) =>
  pipe(
    Array.findLastIndex(nodes, (node) => Option.isSome(sentenceEnd(node))),
    Option.flatMap((index) =>
      Option.flatMap(Array.get(nodes, index), (node) =>
        Option.map(sentenceEnd(node), (text) => [...Array.take(nodes, index), { ...node, text }]),
      ),
    ),
  );

const leadingCharacters = (text: string, count: number) =>
  Array.join(Array.take(Array.fromIterable(text), Math.max(count, 1)), "");

interface ClipBlockOptions {
  readonly block: JSONContent;
  readonly room: number;
  readonly leading: boolean;
}

const hardCut = ({ block, room }: ClipBlockOptions) =>
  pipe(
    Array.head(block.content ?? []),
    Option.map((first) =>
      first.type === "text"
        ? { ...first, text: `${leadingCharacters(first.text ?? "", room - 1)}${ELLIPSIS}` }
        : first,
    ),
    Option.toArray,
  );

const leadingCut = (options: ClipBlockOptions, prefix: ReadonlyArray<JSONContent>) =>
  Array.isNonEmptyReadonlyArray(prefix) ? [...prefix, textNode(ELLIPSIS)] : hardCut(options);

const clipTextBlock = (options: ClipBlockOptions) => {
  const prefix = inlinePrefix(options.block.content ?? [], options.room);
  const kept = Option.orElse(throughLastSentence(prefix), () =>
    Option.liftPredicate(leadingCut(options, prefix), () => options.leading),
  );

  return Option.map(
    Option.filter(kept, (content) => content.length > 0),
    (content): JSONContent => ({ ...options.block, content: [...content] }),
  );
};

interface FitBlocksOptions {
  readonly blocks: ReadonlyArray<JSONContent>;
  readonly budget: number;
  readonly leading: boolean;
}

const fitBlocks = ({ blocks, budget, leading }: FitBlocksOptions) =>
  Array.reduce(blocks, emptyFit(budget), (fit, block) => {
    const weight = plainWeight(block);

    if (fit.cut) return fit;
    if (weight <= fit.room) return { ...fit, kept: [...fit.kept, block], room: fit.room - weight };

    const partial = clipBlock({ block, room: fit.room, leading: leading && fit.kept.length === 0 });

    return { kept: [...fit.kept, ...Option.toArray(partial)], room: 0, cut: true };
  }).kept;

const clipContainer = ({ block, room, leading }: ClipBlockOptions) => {
  const kept = fitBlocks({ blocks: block.content ?? [], budget: room, leading });

  return Option.map(
    Option.liftPredicate(kept, (blocks) => blocks.length > 0),
    (content): JSONContent => ({ ...block, content: [...content] }),
  );
};

const clipBlock = (options: ClipBlockOptions): Option.Option<JSONContent> =>
  Match.value(options.block.type ?? "").pipe(
    Match.when(isNodeOf(TEXT_BLOCKS), () => clipTextBlock(options)),
    Match.when(isNodeOf(CONTAINER_BLOCKS), () => clipContainer(options)),
    Match.orElse(() => Option.liftPredicate(options.block, () => options.leading)),
  );

export const continuationLine = (viewUrl: string) =>
  paragraphNode([linkedText(m.connect_chat_stand_in_continues(), viewUrl)]);

export interface ClipToBudgetOptions {
  readonly document: JSONContent;
  readonly budget: number;
  readonly continuation: JSONContent;
}

export const clipToBudget = ({ document, budget, continuation }: ClipToBudgetOptions) => {
  const blocks = document.content ?? [];

  return Number.sumAll(Array.map(blocks, plainWeight)) <= budget
    ? document
    : { ...document, content: [...fitBlocks({ blocks, budget, leading: true }), continuation] };
};

export interface RenderWithinBudgetOptions<Rendering> {
  readonly document: JSONContent;
  readonly provider: ConnectChatProvider;
  readonly viewUrl: string;
  readonly render: (content: JSONContent) => Rendering;
}

export const renderWithinBudget = <Rendering extends { readonly truncated: boolean }>({
  document,
  provider,
  viewUrl,
  render,
}: RenderWithinBudgetOptions<Rendering>) => {
  const continuation = continuationLine(viewUrl);
  const renderAt = (step: number) =>
    render(
      clipToBudget({
        document,
        budget: Math.floor(STAND_IN_CLIP_BUDGETS[provider] * step),
        continuation,
      }),
    );

  return Array.reduce(
    Array.tailNonEmpty(CLIP_STEPS),
    renderAt(Array.headNonEmpty(CLIP_STEPS)),
    (rendering, step) => (rendering.truncated ? renderAt(step) : rendering),
  );
};
