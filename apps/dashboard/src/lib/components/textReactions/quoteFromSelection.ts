import type { QuoteComposerTarget } from "$lib/components/teams/postView/quoteComposer.svelte";
import type { CurrentSelectionAnchor, SelectionAnchorTarget } from "./selectionAnchor.svelte";
import { getBaseExtensions, quoteContentBlocks, quoteNode } from "@reintersect/tiptap/isomorphic";
import { buildClipboardPayload } from "@reintersect/tiptap-svelte";
import { generateJSON } from "@tiptap/core";
import { Array } from "effect";

interface BuildQuoteFromSelectionOptions {
  readonly current: CurrentSelectionAnchor;
  readonly type: "posts" | "comments";
}

const parseSelectionBlocks = ({ current, type }: BuildQuoteFromSelectionOptions) => {
  const payload = buildClipboardPayload({
    ranges: [current.range],
    container: current.container,
    plainText: current.text,
  });
  if (!payload) return [];

  const document = generateJSON(payload.html, getBaseExtensions({ type }));
  return quoteContentBlocks(document.content ?? []);
};

export const buildQuoteFromSelection = (options: BuildQuoteFromSelectionOptions) => {
  const blocks = parseSelectionBlocks(options);
  const { target, anchor, text } = options.current;
  const content = Array.isNonEmptyArray(blocks)
    ? blocks
    : [{ type: "paragraph", content: [{ type: "text", text }] }];

  return quoteNode({ source: { kind: target.kind, id: target.id }, anchor, content });
};

export const quoteComposerTarget = (target: SelectionAnchorTarget): QuoteComposerTarget =>
  target.rootReplyId === null
    ? { kind: "post" }
    : { kind: "thread", rootReplyId: target.rootReplyId };
