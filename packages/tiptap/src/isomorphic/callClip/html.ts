import type { JSONContent } from "@tiptap/core";
import type { CallClip } from "./schema";
import { Array, Either, Option, pipe, Record } from "effect";
import {
  REI_CLIPBOARD_ORIGIN_ATTRIBUTE,
  REI_CLIPBOARD_ORIGIN_VALUE,
} from "#isomorphic/clipboardOrigin.ts";
import { decodeQuoteAttrs, quoteClipboardAttributes } from "#isomorphic/quote/attrs.ts";
import { type CallClipIdentity, callClipHref, callClipLines, callClipQuoteNode } from "./content";
import { CALL_CLIP_ATTRIBUTE, encodeCallClip } from "./schema";

const BOLD_MARK_TYPE = "bold";

export interface CallClipHtmlOptions {
  readonly clips: Array.NonEmptyReadonlyArray<CallClip>;
  readonly identity: CallClipIdentity | null;
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const paragraph = (inner: string) => `<p>${inner}</p>`;

const rootHtml = (attributes: Record.ReadonlyRecord<string, string>, inner: string) => {
  const stamped = pipe(
    Record.toEntries(attributes),
    Array.map(([name, value]) => `${name}="${escapeHtml(value)}"`),
    Array.join(" "),
  );

  return `<div ${stamped}>${inner}</div>`;
};

const legacyClipHtml = (clip: CallClip) => {
  const quoted = pipe(
    callClipLines(clip),
    Array.map(escapeHtml),
    Array.map(paragraph),
    Array.join(""),
  );
  const link = `<a href="${escapeHtml(callClipHref(clip))}">${escapeHtml(clip.title)}</a>`;

  return rootHtml(
    {
      [REI_CLIPBOARD_ORIGIN_ATTRIBUTE]: REI_CLIPBOARD_ORIGIN_VALUE,
      [CALL_CLIP_ATTRIBUTE]: encodeCallClip(clip),
    },
    `<blockquote>${quoted}</blockquote>${paragraph(link)}`,
  );
};

const inlineHtml = ({ text = "", marks = [] }: JSONContent) =>
  Array.some(marks, ({ type }) => type === BOLD_MARK_TYPE)
    ? `<strong>${escapeHtml(text)}</strong>`
    : escapeHtml(text);

const blockHtml = ({ content = [] }: JSONContent) =>
  paragraph(pipe(content, Array.map(inlineHtml), Array.join("")));

const quoteClipHtml = (clip: CallClip, identity: CallClipIdentity) =>
  Option.flatMap(callClipQuoteNode({ clip, identity }), (quote) =>
    Option.map(Either.getRight(decodeQuoteAttrs(quote.attrs)), (attrs) =>
      rootHtml(
        {
          [REI_CLIPBOARD_ORIGIN_ATTRIBUTE]: REI_CLIPBOARD_ORIGIN_VALUE,
          ...quoteClipboardAttributes(attrs),
          [CALL_CLIP_ATTRIBUTE]: encodeCallClip(clip),
        },
        pipe(quote.content ?? [], Array.map(blockHtml), Array.join("")),
      ),
    ),
  );

const clipHtml = (clip: CallClip, identity: CallClipIdentity | null) =>
  pipe(
    Option.fromNullable(identity),
    Option.flatMap((known) => quoteClipHtml(clip, known)),
    Option.getOrElse(() => legacyClipHtml(clip)),
  );

export const callClipsHtml = ({ clips, identity }: CallClipHtmlOptions) =>
  pipe(
    clips,
    Array.map((clip) => clipHtml(clip, identity)),
    Array.join(""),
  );

export const callClipHtml = (clip: CallClip) => callClipsHtml({ clips: [clip], identity: null });
