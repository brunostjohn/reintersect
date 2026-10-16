import { Extension } from "@tiptap/core";
import { isReintersectClipboardHtml } from "#isomorphic/clipboardOrigin.ts";

/**
 * Source-gated paste cleanup.
 *
 * Replaces the previous PasteCleanupGoogleDocs/Granola/Word extensions, whose regex
 * transforms ran on EVERY paste and destroyed formatting that ProseMirror would have
 * parsed correctly. Behaviors deliberately dropped from the old implementation:
 *
 * - Stripping styled/bare <span>s: stock Bold/Italic/Strike/Underline parse
 *   font-weight/font-style/text-decoration inline styles, so styled spans are a
 *   formatting SIGNAL, not junk. Stripping them merged adjacent text runs and
 *   dropped bold — the "External signalsHiring pace" bug.
 * - Stripping data-id, data-stringify-…, data-list-tree, data-tight, data-indent,
 *   and data-border attributes globally: ProseMirror ignores attributes no parse
 *   rule consumes, and data-id is required by our mention/file/image parse rules.
 * - Stripping Mso classes, class="tight", and <meta charset>: inert to ProseMirror.
 */

/**
 * Reintersect nodes whose parseHTML getAttrs hard-require data-* attributes.
 * Cleanup transforms must never mutate these subtrees.
 */
const PROTECTED_NODES_SELECTOR = [
  '[data-type="mention"]',
  '[data-type="externalReference"]',
  '[data-type="referenceBlock"]',
  '[data-type="poll"]',
  '[data-type="integrationBlock"]',
  '[data-type="emoji"]',
  '[data-type="customEmoji"]',
  "file",
  "file-placeholder",
  "image-placeholder",
].join(", ");

const isProtected = (element: Element): boolean =>
  element.closest(PROTECTED_NODES_SELECTOR) !== null;

/** Google Docs wraps clipboard fragments in <b id="docs-internal-guid-..."> */
export const isGoogleDocsClipboardHtml = (html: string): boolean =>
  html.includes("docs-internal-guid");

export const isWordClipboardHtml = (html: string): boolean =>
  /class="?Mso|urn:schemas-microsoft-com|<o:p[\s/>]|<!--\[if/i.test(html);

/** Slack serializes messages with data-stringify-* attributes */
export const isSlackClipboardHtml = (html: string): boolean => html.includes("data-stringify-");

/**
 * Headings carrying an inline font-weight style (Granola and other TipTap-based
 * apps emit these) would gain a redundant bold mark via stock Bold's font-weight
 * parse rule. Gate on the styled heading itself rather than an app signature so
 * heading-only copies are covered too.
 */
export const hasHeadingFontWeightStyle = (html: string): boolean =>
  /<h[1-6][^>]*style="[^"]*font-weight/i.test(html);

/**
 * Unwrap Google Docs' <b style="font-weight:normal" id="docs-internal-guid-...">
 * fragment wrapper. The HTML parser's active-formatting reconstruction clones the
 * wrapper into every block it spans, so all matches must be unwrapped. Stock Bold
 * already rejects font-weight:normal, so this is defensive tidying — spans and
 * their styles are intentionally left alone.
 */
const cleanupGoogleDocs = (doc: Document) => {
  for (const wrapper of Array.from(doc.querySelectorAll('b[id^="docs-internal-guid-"]'))) {
    wrapper.replaceWith(...Array.from(wrapper.childNodes));
  }
};

/**
 * Slack marks paragraph boundaries with empty spans instead of block elements.
 * Convert them to <br> so the separation survives parsing. The old cleanup
 * stripped these spans entirely, merging adjacent paragraphs.
 */
const cleanupSlack = (doc: Document) => {
  for (const marker of Array.from(
    doc.querySelectorAll('span[data-stringify-type="paragraph-break"]'),
  )) {
    if (isProtected(marker)) continue;
    marker.replaceWith(doc.createElement("br"));
  }
};

/**
 * Remove inline font-weight from headings — it would add a redundant bold mark
 * on top of the heading's own styling, which outlives later block-type changes.
 */
const cleanupHeadingFontWeight = (doc: Document) => {
  for (const heading of Array.from(
    doc.querySelectorAll("h1[style], h2[style], h3[style], h4[style], h5[style], h6[style]"),
  )) {
    if (isProtected(heading) || !(heading instanceof HTMLElement)) continue;
    heading.style.removeProperty("font-weight");
    if (heading.getAttribute("style") === "") {
      heading.removeAttribute("style");
    }
  }
};

const cleanupWord = (doc: Document) => {
  // <o:p> must go through getElementsByTagName — the colon breaks querySelector.
  for (const element of Array.from(doc.getElementsByTagName("o:p"))) {
    element.remove();
  }

  // Word emits literal bullet glyphs ("·  ") in spans marked mso-list:Ignore.
  // CSSOM drops unknown mso-* properties, so the raw attribute must be tested.
  for (const span of Array.from(doc.querySelectorAll("span[style]"))) {
    if (isProtected(span)) continue;
    if (/mso-list:\s*ignore/i.test(span.getAttribute("style") ?? "")) {
      span.remove();
    }
  }

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) {
    comments.push(walker.currentNode);
  }
  for (const comment of comments) {
    comment.parentNode?.removeChild(comment);
  }
};

export const cleanPastedHTML = (html: string): string => {
  if (isReintersectClipboardHtml(html)) return html;

  const cleanups: Array<(doc: Document) => void> = [];
  if (isGoogleDocsClipboardHtml(html)) cleanups.push(cleanupGoogleDocs);
  if (isSlackClipboardHtml(html)) cleanups.push(cleanupSlack);
  if (hasHeadingFontWeightStyle(html)) cleanups.push(cleanupHeadingFontWeight);
  if (isWordClipboardHtml(html)) cleanups.push(cleanupWord);

  if (cleanups.length === 0) return html;
  if (typeof DOMParser === "undefined") return html;

  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const cleanup of cleanups) {
    cleanup(doc);
  }
  return doc.body.innerHTML;
};

export const PasteCleanup = Extension.create({
  name: "pasteCleanup",
  transformPastedHTML(html: string) {
    return cleanPastedHTML(html);
  },
});
