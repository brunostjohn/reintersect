import type { QuoteComposerTarget } from "$lib/components/teams/postView/quoteComposer.svelte";
import type { CurrentSelectionAnchor } from "./selectionAnchor.svelte";
import type { TextReactionTarget } from "./types.ts";
import {
  getBaseExtensions,
  type QuoteSource,
  quoteContentBlocks,
  quoteNode,
} from "@reintersect/tiptap/isomorphic";
import { buildClipboardPayload } from "@reintersect/tiptap-svelte";
import { generateJSON } from "@tiptap/core";
import { Array } from "effect";

interface QuoteSelectionContentOptions {
  readonly current: CurrentSelectionAnchor;
  readonly type: "posts" | "comments";
}

interface BuildQuoteFromSelectionOptions extends QuoteSelectionContentOptions {
  readonly source: QuoteSource;
}

const parseSelectionBlocks = ({ current, type }: QuoteSelectionContentOptions) => {
  const payload = buildClipboardPayload({
    ranges: [current.range],
    container: current.container,
    plainText: current.text,
  });
  if (!payload) return [];

  const document = generateJSON(payload.html, getBaseExtensions({ type }));
  return quoteContentBlocks(document.content ?? []);
};

export const quoteSelectionContent = (options: QuoteSelectionContentOptions) => {
  const blocks = parseSelectionBlocks(options);

  return Array.isNonEmptyArray(blocks)
    ? blocks
    : [{ type: "paragraph", content: [{ type: "text", text: options.current.text }] }];
};

export const buildQuoteFromSelection = ({ source, ...options }: BuildQuoteFromSelectionOptions) =>
  quoteNode({ source, anchor: options.current.anchor, content: quoteSelectionContent(options) });

export const quoteComposerTarget = (target: TextReactionTarget): QuoteComposerTarget =>
  target.rootReplyId === null
    ? { kind: "post" }
    : { kind: "thread", rootReplyId: target.rootReplyId };
