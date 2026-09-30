import type { RecapPane, RecapSummaryView } from "@reintersect/recap-svelte";
import type { RecapPermalink } from "$lib/types";
import { parseRecapSummaryView } from "@reintersect/recap-svelte/views";
import { Option, Schema } from "effect";

const SEGMENT_PARAM = "segment";

const MESSAGE_PARAM = "message";

const PANE_PARAM = "pane";

const VIEW_PARAM = "show";

const decodeSegment = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative()),
);

const decodeMessage = Schema.decodeUnknownOption(Schema.NonEmptyTrimmedString);

const decodePane = Schema.decodeUnknownOption(
  Schema.Literal("summary", "transcript", "chat") satisfies Schema.Schema<RecapPane>,
);

export const SUMMARY_PERMALINK: RecapPermalink = {
  pane: "summary",
  segment: undefined,
  message: undefined,
};

export const segmentPermalink = (segment: number): RecapPermalink => ({
  pane: "transcript",
  segment,
  message: undefined,
});

export const readRecapPermalink = (url: URL): RecapPermalink => {
  const segment = decodeSegment(url.searchParams.get(SEGMENT_PARAM));
  const message = decodeMessage(url.searchParams.get(MESSAGE_PARAM));

  if (Option.isSome(segment)) return segmentPermalink(segment.value);
  if (Option.isSome(message)) return { pane: "chat", segment: undefined, message: message.value };

  return {
    ...SUMMARY_PERMALINK,
    pane: Option.getOrElse(decodePane(url.searchParams.get(PANE_PARAM)), () => "summary" as const),
  };
};

export const recapPermalinkUrl = (url: URL, { pane, segment, message }: RecapPermalink) => {
  const next = new URL(url);

  next.searchParams.delete(SEGMENT_PARAM);
  next.searchParams.delete(MESSAGE_PARAM);
  next.searchParams.delete(PANE_PARAM);
  if (segment !== undefined) next.searchParams.set(SEGMENT_PARAM, String(segment));
  if (message !== undefined) next.searchParams.set(MESSAGE_PARAM, message);
  if (segment === undefined && message === undefined && pane !== "summary") {
    next.searchParams.set(PANE_PARAM, pane);
  }

  return next;
};

export const readRecapView = (url: URL) => parseRecapSummaryView(url.searchParams.get(VIEW_PARAM));

export const recapViewUrl = (url: URL, view: RecapSummaryView) => {
  const next = new URL(url);

  if (view === "all") next.searchParams.delete(VIEW_PARAM);
  else next.searchParams.set(VIEW_PARAM, view);

  return next;
};
