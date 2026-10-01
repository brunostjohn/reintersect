import type { RecapClipCall } from "@reintersect/recap-svelte/clipboard";
import type { CallClip } from "@reintersect/tiptap/isomorphic";
import { recapClipboardHtml } from "@reintersect/recap-svelte/clipboard";
import { callClipHref } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const isTranscriptClip = (clip: CallClip) =>
  clip.body._tag === "transcript" ||
  (clip.body._tag === "text" && clip.body.anchor?.kind === "segment");

interface RecapClipsClipboardPayloadOptions {
  readonly clips: Array.NonEmptyReadonlyArray<CallClip>;
  readonly call: RecapClipCall;
  readonly text: string;
  readonly historicalTranscript: boolean;
}

export const recapClipsClipboardPayload = ({
  clips,
  call,
  text,
  historicalTranscript,
}: RecapClipsClipboardPayloadOptions) => {
  const cleanTranscriptPin = (url: string) => {
    const parsed = new URL(url);

    parsed.searchParams.delete("pane");
    parsed.searchParams.delete("transcriptVersion");
    return parsed.toString();
  };
  const cleanClip = (clip: CallClip) =>
    clip.source._tag === "app"
      ? { ...clip, source: { ...clip.source, url: cleanTranscriptPin(clip.source.url) } }
      : clip;
  const cleanClips = Array.map(clips, (clip) => (isTranscriptClip(clip) ? clip : cleanClip(clip)));
  const cleanCall =
    call.source._tag === "app"
      ? { ...call, source: { ...call.source, url: cleanTranscriptPin(call.source.url) } }
      : call;
  const hasHistoricalTranscriptClip = historicalTranscript && Array.some(clips, isTranscriptClip);

  if (!hasHistoricalTranscriptClip) {
    return { html: recapClipboardHtml({ clips: cleanClips, call: cleanCall }), text };
  }

  const payloads = Array.map(clips, (clip) => {
    const quoteText = clips.length === 1 ? text : clip.text;
    const source = isTranscriptClip(clip) ? clip : cleanClip(clip);
    const href = callClipHref(source);
    const quoted = escapeHtml(quoteText).replaceAll(/\r?\n/gu, "<br>");
    // i18n-ignore: HTML structure around dynamic clipboard content
    const html = `<blockquote>${quoted}</blockquote><p><a href="${escapeHtml(href)}">${escapeHtml(href)}</a></p>`;

    return { html, text: `${quoteText}\n\n${href}` };
  });

  return {
    html: Array.join(
      Array.map(payloads, ({ html }) => html),
      "",
    ),
    text: Array.join(
      Array.map(payloads, ({ text: payloadText }) => payloadText),
      "\n\n",
    ),
  };
};
