import type { SearchAnswerCitation } from "@reintersect/backend/schema";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import Brain from "@lucide/svelte/icons/brain";
import Gavel from "@lucide/svelte/icons/gavel";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import Phone from "@lucide/svelte/icons/phone";
import { formatCallTimestamp } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { resolve } from "$app/paths";

export type MemorySourceLinkKind = NonNullable<
  Extract<SearchAnswerCitation, { kind: "memory" }>["sourceKind"]
>;

export type MemorySourceGlyphKind = MemorySourceLinkKind | "other";

export type CallRecapSource = FrontendAnalyticsEventProperties["call_summary_opened"]["source"];

const RECAP_PATH_PATTERN = /\/conversation\/[^/]+\/call\/[^/]+\/summary\/?$/u;

const RELATIVE_BASE = "https://recap.invalid";

interface CallSourceCandidate {
  readonly sourceKind: MemorySourceLinkKind | null | undefined;
  readonly permalink: string | null;
}

const isRecapPermalink = (permalink: string | null) =>
  permalink !== null && RECAP_PATH_PATTERN.test(new URL(permalink, RELATIVE_BASE).pathname);

export const isCallSource = ({ permalink, sourceKind }: CallSourceCandidate) =>
  sourceKind === "call" ||
  ((sourceKind === null || sourceKind === undefined) && isRecapPermalink(permalink));

interface RecapSegmentOptions {
  readonly href: string;
  readonly seq: number | null;
  readonly source: CallRecapSource | null;
}

export const withRecapSegment = ({ href, seq, source }: RecapSegmentOptions) => {
  const url = new URL(href, RELATIVE_BASE);

  url.searchParams.delete("seg");
  url.searchParams.delete("segment");
  url.searchParams.delete("source");
  if (source !== null) url.searchParams.set("source", source);
  if (seq !== null) url.searchParams.set("segment", String(seq));

  return url.origin === RELATIVE_BASE ? `${url.pathname}${url.search}${url.hash}` : url.toString();
};

interface CallRecapSegmentHrefOptions {
  readonly teamSlug: string;
  readonly postId: string;
  readonly callId: string;
  readonly seq: number | null;
  readonly source: CallRecapSource | null;
}

export const callRecapSegmentHref = ({
  callId,
  postId,
  seq,
  source,
  teamSlug,
}: CallRecapSegmentHrefOptions) =>
  withRecapSegment({
    href: resolve(`/circles/${teamSlug}/conversation/${postId}/call/${callId}/summary`),
    seq,
    source,
  });

export const callRecapTranscriptHref = (options: CallRecapSegmentHrefOptions) => {
  const url = new URL(callRecapSegmentHref(options), RELATIVE_BASE);

  url.searchParams.set("pane", "transcript");

  return `${url.pathname}${url.search}`;
};

interface CallRecapMessageHrefOptions {
  readonly teamSlug: string;
  readonly postId: string;
  readonly callId: string;
  readonly messageId: string;
  readonly source: CallRecapSource | null;
}

export const callRecapMessageHref = ({ messageId, ...call }: CallRecapMessageHrefOptions) => {
  const url = new URL(callRecapSegmentHref({ ...call, seq: null }), RELATIVE_BASE);

  url.searchParams.set("pane", "chat");
  url.searchParams.set("message", messageId);

  return `${url.pathname}${url.search}`;
};

interface CallSourceLabelOptions {
  readonly title: string | null;
  readonly conversationTitle: string | null;
  readonly offsetMs: number | null;
}

export const callSourceLabel = ({ conversationTitle, offsetMs, title }: CallSourceLabelOptions) => {
  const label = title ?? conversationTitle ?? m.calls_recap_source_untitled();

  return offsetMs === null
    ? m.calls_recap_source_label({ title: label })
    : m.calls_recap_source_label_at({ title: label, time: formatCallTimestamp(offsetMs) });
};

export const memorySourceIcon = (kind: MemorySourceGlyphKind | null | undefined) =>
  Match.value(kind).pipe(
    Match.when("call", () => Phone),
    Match.when("decision", () => Gavel),
    Match.whenOr("post", "reply", "conversation", () => MessageCircle),
    Match.orElse(() => Brain),
  );
