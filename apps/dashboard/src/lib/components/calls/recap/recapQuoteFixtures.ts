import type { RecapCopyOptions } from "@reintersect/recap-svelte/clipboard";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { RECAP_PEOPLE, recapTranscriptFixture } from "@reintersect/recap-svelte/fixtures";
import { Array } from "effect";

export const RECAP_QUOTE_CALL_ID = "call-story";

export const RECAP_QUOTE_POST_ID = "post-story";

export const RECAP_TIMELINE_ORIGIN_MS = Date.UTC(2026, 8, 22, 15, 0);

export const RECAP_QUOTE_PEOPLE = new Map(RECAP_PEOPLE.map((person) => [person.id, person]));

export const RECAP_QUOTE_URL = getCallRecapPermalink({
  origin: "https://app.reintersect.com",
  callId: RECAP_QUOTE_CALL_ID,
  postId: RECAP_QUOTE_POST_ID,
  teamSlug: "launch",
});

export const recapQuoteClipOptions = (): RecapCopyOptions => ({
  call: {
    source: { _tag: "app", url: RECAP_QUOTE_URL },
    title: "Importer launch",
    timelineOriginMs: RECAP_TIMELINE_ORIGIN_MS,
  },
  segments: recapTranscriptFixture.segments,
  speakers: RECAP_QUOTE_PEOPLE,
  message: () => undefined,
});

export type RecapStorySelection = "segment" | "turn" | "turns";

interface WordPoint {
  readonly seq: number;
  readonly exact: string;
}

const RECAP_STORY_SELECTIONS: Record<RecapStorySelection, readonly [WordPoint, WordPoint]> = {
  segment: [
    { seq: 2, exact: "add telemetry" },
    { seq: 2, exact: "this week" },
  ],
  turn: [
    { seq: 0, exact: "pick a launch date" },
    { seq: 1, exact: "Retries are the one thing" },
  ],
  turns: [
    { seq: 3, exact: "Thursday works" },
    { seq: 4, exact: "Then let's say Thursday" },
  ],
};

const boundary = (root: Element, { seq, exact }: WordPoint) => {
  const node = root.querySelector(`[data-seg="${seq}"]`)?.firstChild;
  const text = node?.textContent ?? "";

  const start = text.indexOf(exact);

  return node ? { node, start, end: start + exact.length } : null;
};

export const selectTranscriptWords = (root: Element, selection: RecapStorySelection) => {
  const [from, to] = Array.map(RECAP_STORY_SELECTIONS[selection], (point) => boundary(root, point));
  const document = root.ownerDocument;

  if (!(from && to)) return false;

  const range = document.createRange();

  range.setStart(from.node, from.start);
  range.setEnd(to.node, to.end);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
  return true;
};
