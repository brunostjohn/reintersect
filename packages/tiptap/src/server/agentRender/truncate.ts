import type { JSONContent } from "@tiptap/core";
import type { BoundedBlocks, RenderContext } from "./types.ts";
import { Array, Match, String } from "effect";
import { AGENT_BLOCK, INTEGRATION_BLOCK, QUOTE_NODE_TYPE } from "#isomorphic/index.ts";
import { codeText, renderBlock } from "./blocks.ts";
import { renderInline } from "./inline.ts";
import { QUOTE_CLOSE_TAG, quoteOpenTag } from "./quote.ts";
import { BLOCK_SEPARATOR, boundaryCut, ELLIPSIS } from "./tags.ts";

const BLOCK_ATOM_TYPES: ReadonlySet<string> = new Set([
  "image",
  "file",
  "video",
  "poll",
  "referenceBlock",
  AGENT_BLOCK,
  INTEGRATION_BLOCK,
]);

const INLINE_ATOM_TYPES: ReadonlySet<string> = new Set(["externalReference", "videoMoment"]);

const MIN_KEPT_SHARE = 0.5;

const UNBOUNDED: BoundedBlocks = { kept: [], dropped: [], used: 0, cut: false };

interface BoundBlocksOptions {
  readonly blocks: ReadonlyArray<JSONContent>;
  readonly maxChars: number;
  readonly ctx: RenderContext;
}

interface PartialBlockOptions {
  readonly node: JSONContent;
  readonly budget: number;
  readonly ctx: RenderContext;
}

interface PartialBlock {
  readonly text: string;
  readonly dropped: ReadonlyArray<JSONContent>;
}

const isInlineAtom = (node: JSONContent) => INLINE_ATOM_TYPES.has(node.type ?? "");

const isAtom = (node: JSONContent) => isInlineAtom(node) || BLOCK_ATOM_TYPES.has(node.type ?? "");

const collectAtoms = (node: JSONContent): ReadonlyArray<JSONContent> =>
  isAtom(node) ? [node] : Array.flatMap(node.content ?? [], collectAtoms);

const withoutAtoms = (node: JSONContent): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.map(
          Array.filter(node.content, (child) => !isAtom(child)),
          withoutAtoms,
        ),
      };

const renderAtom = (node: JSONContent, ctx: RenderContext) =>
  isInlineAtom(node) ? renderInline([node], ctx) : renderBlock(node, ctx);

const separatorCost = (used: number) => (used === 0 ? 0 : BLOCK_SEPARATOR.length);

const partialQuote = ({ node, budget, ctx }: PartialBlockOptions): PartialBlock => {
  const open = quoteOpenTag(node.attrs, ctx);
  const inner = boundBlocks({
    blocks: node.content ?? [],
    maxChars: budget - open.length - QUOTE_CLOSE_TAG.length - 2,
    ctx: { ...ctx, inQuote: true },
  });

  return {
    text: Array.match(inner.kept, {
      onEmpty: () => "",
      onNonEmpty: (kept) =>
        Array.join([open, Array.join(kept, BLOCK_SEPARATOR), QUOTE_CLOSE_TAG], "\n"),
    }),
    dropped: inner.dropped,
  };
};

const partialCode = ({ node, budget, ctx }: PartialBlockOptions): PartialBlock => {
  const code = codeText(node);
  const overhead = renderBlock(node, ctx).length - code.length;

  return {
    text: renderBlock(
      { ...node, content: [{ type: "text", text: boundaryCut(code, budget - overhead) }] },
      ctx,
    ),
    dropped: [],
  };
};

const partialProse = ({ node, budget, ctx }: PartialBlockOptions): PartialBlock => ({
  text: boundaryCut(renderBlock(withoutAtoms(node), ctx), budget),
  dropped: collectAtoms(node),
});

const partialBlock = (options: PartialBlockOptions) =>
  Match.value(options.node.type ?? "").pipe(
    Match.when(QUOTE_NODE_TYPE, () => partialQuote(options)),
    Match.when("codeBlock", () => partialCode(options)),
    Match.orElse(() => partialProse(options)),
  );

const boundBlocks = ({ blocks, maxChars, ctx }: BoundBlocksOptions): BoundedBlocks =>
  Array.reduce(blocks, UNBOUNDED, (state, node) => {
    if (state.cut) return { ...state, dropped: [...state.dropped, ...collectAtoms(node)] };

    const text = renderBlock(node, ctx);
    const cost = separatorCost(state.used) + text.length;

    if (String.isEmpty(String.trim(text))) return state;
    if (isAtom(node)) return { ...state, kept: [...state.kept, text] };
    if (state.used + cost <= maxChars) {
      return { ...state, kept: [...state.kept, text], used: state.used + cost };
    }

    const partial =
      state.used < maxChars * MIN_KEPT_SHARE
        ? partialBlock({ node, budget: maxChars - state.used - separatorCost(state.used), ctx })
        : { text: "", dropped: collectAtoms(node) };

    return {
      kept: String.isEmpty(String.trim(partial.text)) ? state.kept : [...state.kept, partial.text],
      dropped: [...state.dropped, ...partial.dropped],
      used: maxChars,
      cut: true,
    };
  });

export const renderBoundedBlocks = (options: BoundBlocksOptions) => {
  const { kept, dropped, cut } = boundBlocks(options);
  const atoms = Array.filter(
    Array.map(dropped, (node) => renderAtom(node, options.ctx)),
    (atom) => String.isNonEmpty(String.trim(atom)),
  );

  return Array.join(cut ? [...kept, ELLIPSIS, ...atoms] : kept, BLOCK_SEPARATOR);
};
