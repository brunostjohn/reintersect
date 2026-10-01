import type { RecapCopyOptions } from "@reintersect/recap-svelte/clipboard";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { RECAP_PEOPLE, recapTranscriptFixture } from "@reintersect/recap-svelte/fixtures";
import { Array, Option } from "effect";

export const RECAP_QUOTE_CALL_ID = "call-story";

export const RECAP_QUOTE_POST_ID = "post-story";

export const RECAP_TIMELINE_ORIGIN_MS = Date.UTC(2026, 8, 22, 15, 0);

export const RECAP_QUOTE_PEOPLE = new Map(RECAP_PEOPLE.map((person) => [person.id, person]));

const RECAP_QUOTE_PATH = {
  origin: "https://app.reintersect.com",
  callId: RECAP_QUOTE_CALL_ID,
  postId: RECAP_QUOTE_POST_ID,
  teamSlug: "launch",
};

export const RECAP_QUOTE_URL = getCallRecapPermalink(RECAP_QUOTE_PATH);

export const recapQuoteClipOptions = (transcriptVersion?: number): RecapCopyOptions => ({
  call: {
    source: {
      _tag: "app",
      url: getCallRecapPermalink({
        ...RECAP_QUOTE_PATH,
        pane: transcriptVersion === undefined ? undefined : "transcript",
        transcriptVersion,
      }),
    },
    title: "Importer launch",
    timelineOriginMs: RECAP_TIMELINE_ORIGIN_MS,
  },
  segments: recapTranscriptFixture.segments,
  speakers: RECAP_QUOTE_PEOPLE,
  message: () => undefined,
});

export type RecapStorySelection = "segment" | "turn" | "turns" | "summary";

interface WordPoint {
  readonly selector: string;
  readonly exact: string;
}

const segmentWords = (seq: number, exact: string): WordPoint => ({
  selector: `[data-seg="${seq}"]`,
  exact,
});

const overviewWords = (exact: string): WordPoint => ({
  selector: '[data-recap-target="overview"]',
  exact,
});

const RECAP_STORY_SELECTIONS: Record<RecapStorySelection, readonly [WordPoint, WordPoint]> = {
  segment: [segmentWords(2, "add telemetry"), segmentWords(2, "this week")],
  turn: [segmentWords(0, "pick a launch date"), segmentWords(1, "Retries are the one thing")],
  turns: [segmentWords(3, "Thursday works"), segmentWords(4, "Then let's say Thursday")],
  summary: [overviewWords("picked Thursday"), overviewWords("the importer launch")],
};

const textNodesIn = (node: Node): readonly Node[] =>
  node.nodeType === Node.TEXT_NODE
    ? [node]
    : Array.flatMap(Array.fromIterable(node.childNodes), textNodesIn);

const boundary = (root: Element, { selector, exact }: WordPoint) => {
  const scope = root.querySelector(selector);
  const node = scope
    ? Array.findFirst(textNodesIn(scope), (text) => text.textContent?.includes(exact) === true)
    : Option.none();

  return Option.getOrNull(
    Option.map(node, (found) => {
      const start = found.textContent?.indexOf(exact) ?? 0;

      return { node: found, start, end: start + exact.length };
    }),
  );
};

export const selectRecapWords = (root: Element, selection: RecapStorySelection) => {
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
