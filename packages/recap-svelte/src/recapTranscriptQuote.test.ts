import type { RecapSegmentSlice, RecapTranscriptSegment } from "./types";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { readRecapSelection, recapTranscriptQuote } from "./recapTranscriptQuote";

const segment = (
  seq: number,
  participantId: string,
  startSeconds: number,
  text: string,
): RecapTranscriptSegment => ({
  id: `seg-${seq}`,
  seq,
  participantId,
  startMs: startSeconds * 1000,
  endMs: startSeconds * 1000 + 5000,
  text,
});

const SEGMENTS = [
  segment(0, "ada", 4, "Thanks for making time. The goal today is to pick a launch date."),
  segment(1, "ada", 10, "Retries are the one thing I'm still worried about."),
  segment(2, "sam", 21, "I can add telemetry this week so we see how often they fire."),
];

const SPEAKERS = new Map([
  ["ada", { name: "Ada Lovelace" }],
  ["sam", { name: "Sam Okafor" }],
]);

const sliceOf = (seq: number, exact: string): RecapSegmentSlice => {
  const text = SEGMENTS.find((row) => row.seq === seq)?.text ?? "";
  const start = text.indexOf(exact);

  return { seq, start, end: start + exact.length };
};

const renderTranscript = () => {
  const root = document.createElement("div");

  root.dataset.recapScroller = "transcript";
  root.innerHTML = SEGMENTS.map(
    ({ seq, text }) =>
      `<div data-turn><p class="name">Speaker ${seq}</p><div><p data-seg="${seq}">${text}</p></div></div>`,
  ).join("");
  document.body.append(root);
  return root;
};

const selectWords = (root: Element, from: [number, string], to: [number, string]) => {
  const start = root.querySelector(`[data-seg="${from[0]}"]`)?.firstChild;
  const end = root.querySelector(`[data-seg="${to[0]}"]`)?.firstChild;

  if (!(start && end)) throw new Error("transcript not rendered");

  const range = document.createRange();

  range.setStart(start, (start.textContent ?? "").indexOf(from[1]));
  range.setEnd(end, (end.textContent ?? "").indexOf(to[1]) + to[1].length);
  document.getSelection()?.addRange(range);
};

afterEach(() => {
  document.body.replaceChildren();
  document.getSelection()?.removeAllRanges();
});

describe("recapTranscriptQuote", () => {
  it("names each turn and keeps only the selected words", () => {
    expect(
      recapTranscriptQuote({
        slices: [
          sliceOf(1, "Retries are the one thing I'm still worried about."),
          sliceOf(2, "I can add"),
        ],
        segments: SEGMENTS,
        speakers: SPEAKERS,
      }),
    ).toStrictEqual(
      Option.some({
        fromSeq: 1,
        toSeq: 2,
        startMs: 10_000,
        turns: [
          { name: "Ada Lovelace", text: "Retries are the one thing I'm still worried about." },
          { name: "Sam Okafor", text: "I can add" },
        ],
      }),
    );
  });

  it("refuses words it cannot attribute to a speaker", () => {
    expect(
      recapTranscriptQuote({
        slices: [sliceOf(2, "I can")],
        segments: SEGMENTS,
        speakers: new Map([["ada", { name: "Ada Lovelace" }]]),
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("readRecapSelection", () => {
  it("reads the selected characters of every line it touches", () => {
    const root = renderTranscript();

    selectWords(root, [0, "pick a launch date"], [1, "Retries are the one thing"]);

    expect(readRecapSelection(document.getSelection())?.slices).toEqual([
      sliceOf(0, "pick a launch date."),
      sliceOf(1, "Retries are the one thing"),
    ]);
  });

  it("clamps a selection that starts on a speaker's name to the start of the words", () => {
    const root = renderTranscript();
    const name = root.querySelectorAll(".name")[1]?.firstChild;
    const end = root.querySelector('[data-seg="1"]')?.firstChild;
    const range = document.createRange();

    if (!(name && end)) throw new Error("transcript not rendered");

    range.setStart(name, 2);
    range.setEnd(end, 7);
    document.getSelection()?.addRange(range);

    expect(readRecapSelection(document.getSelection())?.slices).toEqual([
      { seq: 1, start: 0, end: 7 },
    ]);
  });

  it("ignores a selection that leaves the transcript", () => {
    const root = renderTranscript();
    const outside = document.createElement("p");

    outside.textContent = "Summary";
    document.body.prepend(outside);

    const range = document.createRange();
    const end = root.querySelector('[data-seg="0"]')?.firstChild;

    if (!(outside.firstChild && end)) throw new Error("transcript not rendered");

    range.setStart(outside.firstChild, 0);
    range.setEnd(end, 4);
    document.getSelection()?.addRange(range);

    expect(readRecapSelection(document.getSelection())).toBeNull();
  });
});
