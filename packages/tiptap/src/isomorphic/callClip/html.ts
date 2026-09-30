import type { CallClip } from "./schema";
import { Array, pipe } from "effect";
import {
  REI_CLIPBOARD_ORIGIN_ATTRIBUTE,
  REI_CLIPBOARD_ORIGIN_VALUE,
} from "#isomorphic/clipboardOrigin.ts";
import { callClipHref, callClipLines } from "./content";
import { CALL_CLIP_ATTRIBUTE, encodeCallClip } from "./schema";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const paragraph = (inner: string) => `<p>${inner}</p>`;

export const callClipHtml = (clip: CallClip) => {
  const quoted = pipe(
    callClipLines(clip),
    Array.map(escapeHtml),
    Array.map(paragraph),
    Array.join(""),
  );
  const link = `<a href="${escapeHtml(callClipHref(clip))}">${escapeHtml(clip.title)}</a>`;
  const attributes = [
    `${REI_CLIPBOARD_ORIGIN_ATTRIBUTE}="${REI_CLIPBOARD_ORIGIN_VALUE}"`,
    `${CALL_CLIP_ATTRIBUTE}="${escapeHtml(encodeCallClip(clip))}"`,
  ].join(" ");

  return `<div ${attributes}><blockquote>${quoted}</blockquote>${paragraph(link)}</div>`;
};
