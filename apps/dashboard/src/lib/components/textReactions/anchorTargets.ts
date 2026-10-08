import type { CurrentSelectionAnchor } from "./selectionAnchor.svelte.ts";

export const anchorTargetCopyHtml = (current: CurrentSelectionAnchor) =>
  current.target.kind === "surface" ? current.target.copyHtml?.(current) : undefined;
