import type { CallMoment, LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { dropSeatedNotes, dueNotes, noteBody } from "./notes";

const NOTE: CallMoment = {
  id: "segment-4_note",
  kind: "note",
  atMs: 60_000,
  seq: 4,
  participantIdentity: "member:mem_bruno",
  name: "Bruno St John",
  text: "Note for Fabia: the pricing page needs the new tiers,",
  mentionedMemberId: "mem_fabia",
};

const line = (
  seq: number,
  startMs: number,
  text: string,
  participantIdentity = "member:mem_bruno",
): LiveTranscriptSegment => ({
  id: `segment-${seq}`,
  seq,
  participantIdentity,
  name: "Bruno St John",
  startMs,
  endMs: startMs + 2000,
  text,
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 1,
});

describe("dropSeatedNotes", () => {
  const agreement: CallMoment = { ...NOTE, id: "segment-4_agreement", kind: "agreement" };

  it("drops a note for someone in the room and keeps every other moment", () => {
    expect(
      dropSeatedNotes({
        moments: [NOTE, agreement],
        present: [{ identity: "member:mem_fabia", kind: "member", microphone: true }],
        away: [],
      }),
    ).toStrictEqual([agreement]);
  });

  it("keeps a note for someone who stepped out or never joined", () => {
    expect(
      dropSeatedNotes({
        moments: [NOTE],
        present: [{ identity: "member:mem_fabia", kind: "member", microphone: false }],
        away: [{ identity: "member:mem_fabia", untilMs: 2_000_000 }],
      }),
    ).toStrictEqual([NOTE]);
    expect(dropSeatedNotes({ moments: [NOTE], present: [], away: [] })).toStrictEqual([NOTE]);
  });
});

describe("dueNotes", () => {
  it("waits for a note to settle and lets an old one go", () => {
    expect(dueNotes({ moments: [NOTE], nowMs: 70_000 })).toStrictEqual([]);
    expect(dueNotes({ moments: [NOTE], nowMs: 75_000 })).toStrictEqual([NOTE]);
    expect(dueNotes({ moments: [NOTE], nowMs: 60_000 + 180_001 })).toStrictEqual([]);
    expect(
      dueNotes({ moments: [{ ...NOTE, mentionedMemberId: null }], nowMs: 75_000 }),
    ).toStrictEqual([]);
  });
});

describe("noteBody", () => {
  it("joins the speaker's next lines while the sentence runs on", () => {
    const window = [
      line(4, 60_000, "Note for Fabia: the pricing page needs the new tiers,"),
      line(5, 62_500, "and the annual toggle should default to on,"),
      line(6, 63_000, "Sounds good to me.", "member:mem_nadia"),
      line(7, 65_000, "and the FAQ is stale."),
      line(8, 80_000, "Anyway, next topic."),
    ];

    expect(noteBody({ moment: NOTE, firstName: "Fabia", window })).toStrictEqual(
      Option.some({
        body: "the pricing page needs the new tiers, and the annual toggle should default to on, and the FAQ is stale.",
        segment: window[0],
      }),
    );
  });

  it("stops at a new sentence once the note has its words", () => {
    const window = [
      line(4, 60_000, "Note for Fabia: the pricing page needs the new tiers."),
      line(5, 62_500, "Can we get the Q2 usage numbers?"),
    ];
    const alone = { ...NOTE, text: "Note for Fabia." };
    const short = [
      line(4, 60_000, "Note for Fabia."),
      line(5, 62_500, "Pricing."),
      line(6, 65_000, "The tiers are live."),
      line(7, 67_500, "Next topic."),
    ];

    expect(
      Option.map(noteBody({ moment: NOTE, firstName: "Fabia", window }), ({ body }) => body),
    ).toStrictEqual(Option.some("the pricing page needs the new tiers."));
    expect(
      Option.map(
        noteBody({ moment: alone, firstName: "Fabia", window: short }),
        ({ body }) => body,
      ),
    ).toStrictEqual(Option.some("Pricing. The tiers are live."));
  });

  it("takes the lines after a name said alone as the note", () => {
    const held = {
      ...NOTE,
      text: "Note for Fabia. The digest needs a quiet hours setting before we ship it.",
    };
    const window = [
      line(4, 60_000, "Note for Fabia."),
      line(5, 62_500, "The digest needs a quiet hours setting before we ship it."),
      line(6, 65_000, "Right, what's next on the list?"),
    ];

    expect(noteBody({ moment: held, firstName: "Fabia", window })).toStrictEqual(
      Option.some({
        body: "The digest needs a quiet hours setting before we ship it.",
        segment: window[0],
      }),
    );
    expect(
      Option.map(noteBody({ moment: held, firstName: "Fabia", window: [] }), ({ body }) => body),
    ).toStrictEqual(Option.some("The digest needs a quiet hours setting before we ship it."));
  });

  it("passes on nothing for a name said alone with nothing after it", () => {
    const alone = { ...NOTE, text: "Note for Fabia." };
    const window = [
      line(4, 60_000, "Note for Fabia."),
      line(5, 70_000, "The digest needs a quiet hours setting."),
    ];

    expect(noteBody({ moment: alone, firstName: "Fabia", window })).toStrictEqual(Option.none());
    expect(noteBody({ moment: alone, firstName: "Fabia", window: [] })).toStrictEqual(
      Option.none(),
    );
  });

  it("stops after three following lines and clips a long note", () => {
    const window = [
      line(4, 60_000, "Note for Fabia: the pricing page needs the new tiers"),
      line(5, 62_000, "one"),
      line(6, 64_000, "two"),
      line(7, 66_000, "three"),
      line(8, 68_000, "four"),
    ];
    const long = [line(4, 60_000, `Note for Fabia: ${"pricing tiers ".repeat(60)}`)];

    expect(
      Option.map(noteBody({ moment: NOTE, firstName: "Fabia", window }), ({ body }) => body),
    ).toStrictEqual(Option.some("the pricing page needs the new tiers one two three"));
    expect(
      Option.map(
        noteBody({ moment: NOTE, firstName: "Fabia", window: long }),
        ({ body }) => body.length,
      ),
    ).toStrictEqual(Option.some(400));
  });

  it("leaves the addressee's last name out of the note", () => {
    const window = [
      line(4, 60_000, "Note for Fabia Moreno: the pricing page needs the new tiers,"),
    ];

    expect(
      Option.map(
        noteBody({ moment: NOTE, firstName: "Fabia", lastName: "Moreno", window }),
        ({ body }) => body,
      ),
    ).toStrictEqual(Option.some("the pricing page needs the new tiers,"));
    expect(
      Option.map(
        noteBody({ moment: NOTE, firstName: "Fabia", lastName: "Moreno", window: [] }),
        ({ body }) => body,
      ),
    ).toStrictEqual(Option.some("the pricing page needs the new tiers,"));
  });

  it("falls back to the moment when the window no longer holds the line", () => {
    expect(noteBody({ moment: NOTE, firstName: "Fabia", window: [] })).toStrictEqual(
      Option.some({
        body: "the pricing page needs the new tiers,",
        segment: {
          id: "segment-4",
          seq: 4,
          startMs: 60_000,
          endMs: 60_000,
          text: NOTE.text,
        },
      }),
    );
  });
});
