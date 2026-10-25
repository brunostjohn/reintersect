import type { VoiceMemoSummary } from "@reintersect/voice";
import type { MemoSpeakerRow } from "./speakers.ts";
import { describe, expect, it } from "@effect/vitest";
import { memoExternalItems, restatedPromises } from "./externals.ts";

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

const SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Acme quote",
  gist: "Sam owes the quote.",
  topics: [],
  items: [
    {
      kind: "ask",
      text: "Send the signed copy",
      speaker: 0,
      owner: null,
      addressee: 1,
      segmentSeq: 0,
    },
    {
      kind: "action",
      text: "Send the quote by Friday",
      speaker: 1,
      owner: 1,
      addressee: null,
      segmentSeq: 1,
    },
    {
      kind: "ask",
      text: "Check the numbers",
      speaker: 0,
      owner: null,
      addressee: 2,
      segmentSeq: 2,
    },
    {
      kind: "action",
      text: "Draft the reply",
      speaker: 0,
      owner: 0,
      addressee: null,
      segmentSeq: 2,
    },
    {
      kind: "note",
      text: "Renewal is in March",
      speaker: 1,
      owner: null,
      addressee: 1,
      segmentSeq: 1,
    },
  ],
};

const SEGMENTS = [
  { seq: 0, text: "Sam, can you send me the signed copy?" },
  { seq: 1, text: "I'll send the quote by Friday." },
  { seq: 2, text: "Priya, check the numbers." },
];

describe("memoExternalItems", () => {
  it("turns asks to and actions by named external voices into waits and promises, a guessed voice's as probable", () => {
    expect(memoExternalItems({ summary: SUMMARY, speakers: SPEAKERS, segments: SEGMENTS })).toEqual(
      {
        waits: [
          {
            personId: "person-sam",
            probable: true,
            segmentSeq: 0,
            text: "Send the signed copy",
            quote: "Sam, can you send me the signed copy?",
          },
        ],
        promises: [
          {
            personId: "person-sam",
            probable: true,
            segmentSeq: 1,
            text: "Send the quote by Friday",
            quote: "I'll send the quote by Friday.",
          },
        ],
      },
    );
  });

  it("follows a merged person to the surviving one", () => {
    const merged: ReadonlyArray<MemoSpeakerRow> = [
      {
        index: 1,
        resolution: "labeled",
        person: {
          ...person("person-old", "external", "Sam"),
          mergedInto: person("person-sam", "external", "Sam Lee"),
        },
      },
    ];

    expect(
      memoExternalItems({ summary: SUMMARY, speakers: merged, segments: SEGMENTS }).promises,
    ).toMatchObject([{ personId: "person-sam" }]);
  });

  it("never makes a wait out of an ask a voice put to itself", () => {
    const selfAsked: VoiceMemoSummary = {
      ...SUMMARY,
      items: [
        {
          kind: "ask",
          text: "Remind me to send the quote",
          speaker: 1,
          owner: null,
          addressee: 1,
          segmentSeq: 1,
        },
      ],
    };

    expect(
      memoExternalItems({ summary: selfAsked, speakers: SPEAKERS, segments: SEGMENTS }).waits,
    ).toStrictEqual([]);
  });

  it("clears probable once the guessed voice is confirmed", () => {
    const confirmed: ReadonlyArray<MemoSpeakerRow> = [
      { index: 1, resolution: "labeled", person: person("person-sam", "external", "Sam Lee") },
    ];

    expect(
      memoExternalItems({ summary: SUMMARY, speakers: confirmed, segments: SEGMENTS }),
    ).toMatchObject({
      waits: [{ personId: "person-sam", probable: false }],
      promises: [{ personId: "person-sam", probable: false }],
    });
  });
});

describe("restatedPromises", () => {
  const promise = (text: string, personId = "person-sam") => ({
    personId,
    probable: true,
    segmentSeq: 1,
    text,
    quote: "Yes. I will send the signed statement of work on Friday morning.",
  });
  const OPEN = [
    {
      id: "promise-sow",
      personId: "person-sam",
      text: "Send the signed statement of work by Friday.",
    },
  ];

  it("updates the earlier promise when a later memo restates it with a new time", () => {
    const later = promise("Send the signed statement of work by Friday morning");

    expect(restatedPromises({ promises: [later], open: OPEN })).toStrictEqual([
      [],
      [{ id: "promise-sow", promise: later }],
    ]);
  });

  it("keeps a different deed, or someone else's promise, as a new promise", () => {
    const review = promise("Review the signed statement of work next week");
    const priya = promise("Send the signed statement of work by Friday morning", "person-priya");

    expect(restatedPromises({ promises: [review, priya], open: OPEN })).toStrictEqual([
      [review, priya],
      [],
    ]);
  });
});
