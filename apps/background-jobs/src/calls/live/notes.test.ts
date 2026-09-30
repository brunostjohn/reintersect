import type { CallMoment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { dropSeatedNotes } from "./notes";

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

  it("drops a note it could not address", () => {
    expect(
      dropSeatedNotes({ moments: [{ ...NOTE, mentionedMemberId: null }], present: [], away: [] }),
    ).toStrictEqual([]);
  });
});
