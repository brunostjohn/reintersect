import type { RecapPerson } from "@reintersect/recap-svelte";
import type { RecapSegmentSlice } from "@reintersect/recap-svelte/clipboard";
import type { CallTranscriptSegment } from "$lib/components/calls/block/types";
import { CALL_QUOTE_MAX_SEGMENT_SPAN } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { quotableSpeakers, recapQuoteDraft } from "./recapQuote";

const RECAP_ANCHOR_CALL_ID = "call-story";

const RECAP_ANCHOR_POST_ID = "post-story";

const RECAP_TIMELINE_ORIGIN_MS = Date.UTC(2026, 8, 22, 15, 0);

const person = (id: string, name: string): RecapPerson => ({
  id,
  name,
  kind: "member",
  memberId: `member-${id}`,
  image: null,
  imageSrcset: undefined,
  joined: true,
  handle: null,
});

const RECAP_ANCHOR_PEOPLE = new Map([
  ["ada", person("ada", "Ada Lovelace")],
  ["sam", person("sam", "Sam Okafor")],
  ["priya", person("priya", "Priya Shah")],
]);

const segment = (
  seq: number,
  participantId: string,
  startSeconds: number,
  text: string,
): CallTranscriptSegment => ({
  id: `seg-${seq}`,
  seq,
  participantId,
  startMs: startSeconds * 1000,
  endMs: startSeconds * 1000 + 5000,
  text,
});

const segments = [
  segment(
    0,
    "ada",
    4,
    "Thanks for making time. The goal today is to pick a launch date for the importer.",
  ),
  segment(1, "ada", 10, "Retries are the one thing I'm still worried about."),
  segment(2, "sam", 21, "I can add telemetry this week so we see how often they fire."),
  segment(
    3,
    "priya",
    38,
    "From the partner side, Thursday works if we get the brief by Wednesday.",
  ),
  segment(4, "ada", 52, "Then let's say Thursday, and we roll out to ten percent first."),
];

const SPEAKERS = ["ada", "sam", "priya"];

const recapLongAnchorTranscript = () => ({
  segments: Array.from({ length: 300 }, (_, seq) =>
    segment(
      seq,
      SPEAKERS[Math.floor(seq / 3) % SPEAKERS.length] ?? "ada",
      seq * 6,
      `Line ${seq} of the call.`,
    ),
  ),
});

const draftFor = (slices: readonly RecapSegmentSlice[], options = { segments }) =>
  recapQuoteDraft({
    slices,
    segments: options.segments,
    people: RECAP_ANCHOR_PEOPLE,
    callId: RECAP_ANCHOR_CALL_ID,
    postId: RECAP_ANCHOR_POST_ID,
    timelineOriginMs: RECAP_TIMELINE_ORIGIN_MS,
  });

const sliceOf = (seq: number, exact: string): RecapSegmentSlice => {
  const text = segments.find((segment) => segment.seq === seq)?.text ?? "";
  const start = text.indexOf(exact);

  return { seq, start, end: start + exact.length };
};

describe("recapQuoteDraft", () => {
  it("quotes the words selected inside one line, snapped to whole words", () => {
    const draft = draftFor([{ ...sliceOf(2, "add telemetry this week"), start: 8 }]);

    expect(Option.getOrThrow(draft)).toEqual({
      source: {
        kind: "call",
        id: RECAP_ANCHOR_CALL_ID,
        postId: RECAP_ANCHOR_POST_ID,
        fromSeq: 2,
        toSeq: 2,
        startMs: 21_000,
        spokenAt: RECAP_TIMELINE_ORIGIN_MS + 21_000,
      },
      turns: [{ name: "Sam Okafor", text: "add telemetry this week" }],
    });
  });

  it("joins the lines of one turn and trims only its outer edges", () => {
    const draft = draftFor([
      sliceOf(0, "pick a launch date for the importer."),
      sliceOf(1, "Retries are the one thing"),
    ]);

    expect(Option.getOrThrow(draft).turns).toEqual([
      {
        name: "Ada Lovelace",
        text: "pick a launch date for the importer. Retries are the one thing",
      },
    ]);
  });

  it("splits a selection across turns into one bold name per turn", () => {
    const draft = Option.getOrThrow(
      draftFor([
        sliceOf(3, "Thursday works if we get the brief by Wednesday."),
        sliceOf(4, "Then"),
      ]),
    );

    expect(draft.source.fromSeq).toBe(3);
    expect(draft.source.toSeq).toBe(4);
    expect(draft.source.startMs).toBe(38_000);
    expect(draft.turns).toEqual([
      { name: "Priya Shah", text: "Thursday works if we get the brief by Wednesday." },
      { name: "Ada Lovelace", text: "Then" },
    ]);
  });

  it("drops an edge line whose selected part is only whitespace", () => {
    const padded = segments.map((segment) =>
      segment.seq === 1 ? { ...segment, text: `${segment.text}  ` } : segment,
    );
    const end = padded[1]?.text.length ?? 0;
    const draft = Option.getOrThrow(
      draftFor([{ seq: 1, start: end - 2, end }, sliceOf(2, "I can")], { segments: padded }),
    );

    expect(draft.source.fromSeq).toBe(2);
    expect(draft.turns).toEqual([{ name: "Sam Okafor", text: "I can" }]);
  });

  it("refuses a quote when a speaker is unknown", () => {
    const strangers = segments.map((segment) => ({ ...segment, participantId: "stranger" }));

    expect(Option.isNone(draftFor([sliceOf(2, "I can")], { segments: strangers }))).toBe(true);
  });

  it("offers no quote that includes a member whose name this client cannot read", () => {
    const people = quotableSpeakers(
      [...RECAP_ANCHOR_PEOPLE.values()],
      [{ id: "sam", kind: "member", member: undefined }],
    );
    const quote = (slices: readonly RecapSegmentSlice[]) =>
      recapQuoteDraft({
        slices,
        segments,
        people,
        callId: RECAP_ANCHOR_CALL_ID,
        postId: RECAP_ANCHOR_POST_ID,
        timelineOriginMs: RECAP_TIMELINE_ORIGIN_MS,
      });

    expect([...people.keys()]).toEqual(["ada", "priya"]);
    expect(Option.isNone(quote([sliceOf(1, "Retries"), sliceOf(2, "I can")]))).toBe(true);
    expect(Option.isSome(quote([sliceOf(1, "Retries")]))).toBe(true);
  });

  it("clamps a long selection to the largest span the server accepts", () => {
    const long = recapLongAnchorTranscript().segments;
    const draft = Option.getOrThrow(
      draftFor(
        [
          { seq: 10, start: 0, end: 5 },
          { seq: 200, start: 0, end: 5 },
        ],
        { segments: long },
      ),
    );

    expect(draft.source.fromSeq).toBe(10);
    expect(draft.source.toSeq).toBe(10 + CALL_QUOTE_MAX_SEGMENT_SPAN);
  });

  it("offers nothing for an empty selection", () => {
    expect(Option.isNone(draftFor([]))).toBe(true);
  });
});
