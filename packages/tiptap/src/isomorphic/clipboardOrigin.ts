/**
 * Attribute stamped on the root of clipboard HTML written by Reintersect's copy
 * interceptor (see svelte/staticRenderer/copyCanonicalizer.ts). The paste pipeline
 * treats HTML carrying this marker as in-app content and skips external-app cleanup.
 */
export const REI_CLIPBOARD_ORIGIN_ATTRIBUTE = "data-rei-content";
export const REI_CLIPBOARD_ORIGIN_VALUE = "1";
export const REI_CLIPBOARD_ORIGIN_MARKER = `${REI_CLIPBOARD_ORIGIN_ATTRIBUTE}="${REI_CLIPBOARD_ORIGIN_VALUE}"`;

/**
 * True when pasted HTML was written by Reintersect's copy interceptor. Such HTML
 * is already canonical for our schema and must not be run through external-app
 * paste cleanup.
 *
 * Deliberately does NOT treat ProseMirror's data-pm-slice annotation as in-app:
 * third-party ProseMirror/TipTap apps (Granola among them) stamp it on their
 * copies too, and those must still go through cleanup. Copies from our own live
 * editor carry no external-app signature, so they pass through untouched anyway.
 */
export const isReintersectClipboardHtml = (html: string): boolean =>
  html.includes(REI_CLIPBOARD_ORIGIN_MARKER);
