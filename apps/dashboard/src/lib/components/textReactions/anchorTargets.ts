import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { CurrentSelectionAnchor } from "./selectionAnchor.svelte.ts";
import type { SelectionAnchorTarget } from "./types.ts";

export const anchorTargetQuoteSource = (target: SelectionAnchorTarget): QuoteSource | null =>
  target.kind === "surface" ? target.copySource : { kind: target.kind, id: target.id };

export const anchorTargetCopyHtml = (current: CurrentSelectionAnchor) =>
  current.target.kind === "surface" ? current.target.copyHtml?.(current) : undefined;
