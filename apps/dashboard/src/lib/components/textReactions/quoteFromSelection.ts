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

const quoteSelectionContainer = ({ container, range }: CurrentSelectionAnchor) => {
  const ancestor = range.commonAncestorContainer;
  const element = ancestor instanceof Element ? ancestor : ancestor.parentElement;
  const item = element?.closest("li");
  if (!item) return container;

  const start = range.startContainer;
  const end = range.endContainer;
  const startsInItem =
    (start instanceof Element ? start : start.parentElement)?.closest("li") === item;
  const endsInItem = (end instanceof Element ? end : end.parentElement)?.closest("li") === item;
  const selectedText = range.toString().trim();
  const selectsItemText =
    selectedText === item.textContent?.trim() ||
    selectedText === item.querySelector(":scope > p")?.textContent?.trim();
  if (!startsInItem || (endsInItem && !selectsItemText)) return item;

  return item.parentElement?.parentElement?.closest("li") ?? container;
};

const parseSelectionBlocks = ({ current, type }: QuoteSelectionContentOptions) => {
  const payload = buildClipboardPayload({
    ranges: [current.range],
    container: quoteSelectionContainer(current),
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
