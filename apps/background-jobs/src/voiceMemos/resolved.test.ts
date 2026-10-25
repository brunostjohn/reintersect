import type { OpenExternalItem } from "#people/openExternalItems";
import type { MemoSpeakerRow } from "./speakers.ts";
import { describe, expect, it } from "@effect/vitest";
import { memoOpenCandidates, memoResolutions } from "./resolved.ts";

const person = (id: string, kind: "member" | "external", name: string) => ({
  id,
  kind,
  name,
  member: null,
  mergedInto: null,
});

const SPEAKERS: ReadonlyArray<MemoSpeakerRow> = [
  { index: 0, resolution: "confirmed", person: person("person-bruno", "member", "Bruno St John") },
  { index: 1, resolution: "auto", person: person("person-sam", "external", "Sam Lee") },
  { index: 2, resolution: "pending", person: person("person-priya", "external", "Priya Shah") },
];

const ITEMS: ReadonlyArray<OpenExternalItem> = [
  { target: "promise", id: "promise-1", personId: "person-sam", text: "Send the signed copy" },
  { target: "wait", id: "wait-1", personId: "person-sam", text: "Share the pilot budget" },
  { target: "wait", id: "wait-2", personId: "person-priya", text: "Send the renewal" },
];

describe("memoOpenCandidates", () => {
  it("lists what named outside speakers still owe, under handles, and nobody else's", () => {
    expect(
      memoOpenCandidates({ speakers: SPEAKERS, items: ITEMS }).map(
        ({ handle, speakerIndex, kind, text }) => ({ handle, speakerIndex, kind, text }),
      ),
    ).toStrictEqual([
      { handle: "o1", speakerIndex: 1, kind: "promise", text: "Send the signed copy" },
      { handle: "o2", speakerIndex: 1, kind: "ask", text: "Share the pilot budget" },
    ]);
  });
});

describe("memoResolutions", () => {
  it("keeps only listed handles cited on a line the memo has, once each", () => {
    const candidates = memoOpenCandidates({ speakers: SPEAKERS, items: ITEMS });

    expect(
      memoResolutions({
        resolved: [
          { item: "o1", segmentSeq: 3 },
          { item: " O1 ", segmentSeq: 4 },
          { item: "o2", segmentSeq: 99 },
          { item: "o9", segmentSeq: 3 },
        ],
        candidates,
        lines: [
          { seq: 3, text: "The signed copy is in your inbox." },
          { seq: 4, text: "Here it is." },
        ],
      }),
    ).toStrictEqual([{ target: "promise", id: "promise-1", segmentSeq: 3 }]);
  });

  it("leaves a promise open when the line only promises it again, even with a new day", () => {
    const sow: ReadonlyArray<OpenExternalItem> = [
      {
        target: "promise",
        id: "promise-sow",
        personId: "person-sam",
        text: "Send the signed statement of work by Friday.",
      },
    ];
    const candidates = memoOpenCandidates({ speakers: SPEAKERS, items: sow });
    const resolutionsFor = (text: string) =>
      memoResolutions({
        resolved: [{ item: "o1", segmentSeq: 1 }],
        candidates,
        lines: [{ seq: 1, text }],
      });

    expect(
      resolutionsFor("Yes. I will send the signed statement of work on Friday morning."),
    ).toStrictEqual([]);
    expect(resolutionsFor("Yes, I\u2019ll send it Friday morning.")).toStrictEqual([]);
    expect(resolutionsFor("We sent the signed statement of work this morning.")).toStrictEqual([
      { target: "promise", id: "promise-sow", segmentSeq: 1 },
    ]);
    expect(resolutionsFor("I've sent it, and I'll send the countersigned copy too.")).toStrictEqual(
      [{ target: "promise", id: "promise-sow", segmentSeq: 1 }],
    );
  });

  it("still lets a promised answer close an ask", () => {
    const seats: ReadonlyArray<OpenExternalItem> = [
      { target: "wait", id: "wait-seats", personId: "person-sam", text: "Confirm the seat count" },
    ];

    expect(
      memoResolutions({
        resolved: [{ item: "o1", segmentSeq: 2 }],
        candidates: memoOpenCandidates({ speakers: SPEAKERS, items: seats }),
        lines: [{ seq: 2, text: "We will take forty seats." }],
      }),
    ).toStrictEqual([{ target: "wait", id: "wait-seats", segmentSeq: 2 }]);
  });
});
