import type { RecapPane, RecapSummaryView } from "@reintersect/recap-svelte";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import { getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { decodeCallSummaryTargetParam } from "@reintersect/effect/schema/externalReferences";
import { parseRecapSummaryView } from "@reintersect/recap-svelte";
import { Option, Schema } from "effect";
import { replaceState } from "$app/navigation";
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

const MessageParam = Schema.NonEmptyTrimmedString;

const decodeSource = Schema.decodeUnknownOption(SummarySource);

const decodeSegment = Schema.decodeUnknownOption(SegmentParam);

const decodeMessage = Schema.decodeUnknownOption(MessageParam);

const decodePane = Schema.decodeUnknownOption(RecapPaneParam);

export const readRecapParams = (url: URL) => ({
  source: Option.getOrUndefined(decodeSource(url.searchParams.get("source"))),
  focusSeq: Option.getOrUndefined(decodeSegment(url.searchParams.get("segment"))),
  focusMessageId: Option.getOrUndefined(decodeMessage(url.searchParams.get("message"))),
  focusItem: Option.getOrUndefined(decodeCallSummaryTargetParam(url.searchParams.get("item"))),
  initialPane: Option.getOrElse(decodePane(url.searchParams.get("pane")), () => "summary" as const),
  summaryView: parseRecapSummaryView(url.searchParams.get("show")),
});

const replaceParams = (edit: (params: URLSearchParams) => void) => {
  const url = new URL(location.href);

  edit(url.searchParams);
  replaceState(url, page.state);
};

export const replaceSegmentParam = (seq: number) =>
  replaceParams((params) => {
    params.set("segment", String(seq));
    params.delete("message");
    params.delete("item");
    params.delete("pane");
    params.delete("source");
  });

export const replacePaneParam = (pane: RecapPane) =>
  replaceParams((params) => {
    params.delete("segment");
    params.delete("message");
    params.delete("item");
    params.delete("source");
    if (pane === "summary") params.delete("pane");
    else params.set("pane", pane);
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
  url.searchParams.delete("show");
  return url.toString();
};

export const publicRecapUrl = (token: string) =>
  getPublicCallRecapPermalink({ origin: SHARE_URL, token });
