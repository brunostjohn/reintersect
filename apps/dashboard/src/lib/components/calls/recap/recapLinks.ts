import type { RecapPane, RecapSummaryView } from "@reintersect/recap-svelte";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import { getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { decodeCallSummaryTargetParam } from "@reintersect/effect/schema/externalReferences";
import { parseRecapSummaryView } from "@reintersect/recap-svelte/views";
import { Option, Schema } from "effect";
import { goto, replaceState } from "$app/navigation";
import { page } from "$app/state";
import { SHARE_URL } from "$lib/constants";

export type CallSummaryOpenSource =
  FrontendAnalyticsEventProperties["call_summary_opened"]["source"];

const SummarySource = Schema.Literal(
  "card",
  "timeline",
  "notification",
  "citation",
  "search",
  "share",
) satisfies Schema.Schema<CallSummaryOpenSource>;

const RecapPaneParam = Schema.Literal(
  "summary",
  "transcript",
  "chat",
) satisfies Schema.Schema<RecapPane>;

const SegmentParam = Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative());

const TranscriptVersionParam = SegmentParam;

const MessageParam = Schema.NonEmptyTrimmedString;

const decodeSource = Schema.decodeUnknownOption(SummarySource);

const decodeSegment = Schema.decodeUnknownOption(SegmentParam);

const decodeTranscriptVersion = Schema.decodeUnknownOption(TranscriptVersionParam);

const decodeMessage = Schema.decodeUnknownOption(MessageParam);

const decodePane = Schema.decodeUnknownOption(RecapPaneParam);

export const readRecapParams = (url: URL) => {
  const initialPane = Option.getOrElse(
    decodePane(url.searchParams.get("pane")),
    () => "summary" as const,
  );

  return {
    source: Option.getOrUndefined(decodeSource(url.searchParams.get("source"))),
    focusSeq: Option.getOrUndefined(decodeSegment(url.searchParams.get("segment"))),
    focusMessageId: Option.getOrUndefined(decodeMessage(url.searchParams.get("message"))),
    focusItem: Option.getOrUndefined(decodeCallSummaryTargetParam(url.searchParams.get("item"))),
    initialPane,
    pinnedTranscriptVersion:
      initialPane === "transcript"
        ? Option.getOrUndefined(decodeTranscriptVersion(url.searchParams.get("transcriptVersion")))
        : undefined,
    summaryView: parseRecapSummaryView(url.searchParams.get("show")),
  };
};

const replaceParams = (edit: (params: URLSearchParams) => void) => {
  const url = new URL(location.href);

  edit(url.searchParams);
  replaceState(url, page.state);
};

export const replaceSegmentParam = (seq: number, transcriptVersion?: number) =>
  replaceParams((params) => {
    params.delete("message");
    params.delete("item");
    params.delete("pane");
    params.delete("segment");
    params.delete("source");
    params.delete("transcriptVersion");
    params.set("pane", "transcript");
    params.set("segment", String(seq));
    if (transcriptVersion !== undefined) params.set("transcriptVersion", String(transcriptVersion));
  });

export const openSegmentParam = (seq: number, transcriptVersion: number) => {
  const url = new URL(location.href);

  url.hash = "";
  url.searchParams.delete("message");
  url.searchParams.delete("item");
  url.searchParams.delete("source");
  url.searchParams.set("pane", "transcript");
  url.searchParams.set("segment", String(seq));
  url.searchParams.set("transcriptVersion", String(transcriptVersion));

  return goto(url, { replaceState: true, noScroll: true, keepFocus: true });
};

export const replacePaneParam = (pane: RecapPane) =>
  replaceParams((params) => {
    const transcriptVersion =
      params.get("pane") === "transcript" ? params.get("transcriptVersion") : null;

    params.delete("segment");
    params.delete("message");
    params.delete("item");
    params.delete("source");
    params.delete("transcriptVersion");
    if (pane === "summary") params.delete("pane");
    else params.set("pane", pane);
    if (pane === "transcript" && transcriptVersion !== null)
      params.set("transcriptVersion", transcriptVersion);
  });

export const replaceViewParam = (view: RecapSummaryView) =>
  replaceParams((params) => {
    if (view === "all") params.delete("show");
    else params.set("show", view);
  });

export const shareableRecapUrl = () => {
  const url = new URL(page.url);

  url.searchParams.delete("source");
  url.searchParams.delete("segment");
  url.searchParams.delete("message");
  url.searchParams.delete("item");
  url.searchParams.delete("pane");
  url.searchParams.delete("transcriptVersion");
  url.searchParams.delete("show");
  return url.toString();
};

export const publicRecapUrl = (token: string) =>
  getPublicCallRecapPermalink({ origin: SHARE_URL, token });
