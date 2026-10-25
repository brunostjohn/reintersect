import type { CallEcho, CallLiveItem } from "$lib/components/calls/types";
import type { RecorderNote, RecorderSectionStart } from "./types";
import { describe, expect, it } from "vitest";
import { buildSections, NOTES_PER_SECTION, sectionIdAt } from "./recorderDocument";

const starts: readonly RecorderSectionStart[] = [
  { id: "opening", heading: "Pricing", startMs: 0 },
  { id: "topic:900000", heading: "Onboarding emails", startMs: 840_000 },
];

const item = (id: string, atMs: number, status: CallLiveItem["status"] = "open") =>
  ({
    id,
    kind: "action",
    status,
    text: id,
    quote: id,
    seq: 1,
    atMs,
    speakerIdentity: "member:room",
    speakerName: "Bruno",
    ownerParticipantId: null,
    ownerIdentity: null,
    ownerName: null,
    ownerMemberId: null,
    addresseeMemberId: null,
    addresseeName: null,
    reachesAt: null,
    createdAt: 0,
  }) satisfies CallLiveItem;

const echo = (kind: CallEcho["kind"], atMs: number | null): CallEcho => ({
  id: `${kind}-${atMs}`,
  kind,
  text: kind,
  quote: null,
  permalink: null,
  observedAt: 1,
  sourceLabel: null,
  memberId: null,
  action: null,
  atMs,
});

const note = (id: string): RecorderNote => ({ id, kind: "open", title: id, atMs: null });

describe("sectionIdAt", () => {
  it("places a moment in the latest section that started before it", () => {
    expect(sectionIdAt({ starts, atMs: 10 })).toBe("opening");
    expect(sectionIdAt({ starts, atMs: 850_000 })).toBe("topic:900000");
  });
});

describe("buildSections", () => {
  it("files items and echoes under their topic, skips dismissed items and marks the current one", () => {
    const sections = buildSections({
      starts,
      items: [item("early", 100_000), item("late", 860_000), item("gone", 870_000, "dismissed")],
      echoes: [echo("decision", 120_000), echo("figure", 130_000), echo("pastCall", 880_000)],
      anchoredNotes: new Map([["opening", [note("open-1")]]]),
    });

    expect(sections.map(({ id, current }) => [id, current])).toEqual([
      ["opening", false],
      ["topic:900000", true],
    ]);
    expect(sections[0]?.items.map(({ id }) => id)).toEqual(["early"]);
    expect(sections[1]?.items.map(({ id }) => id)).toEqual(["late"]);
    expect(sections[0]?.notes.map(({ kind }) => kind)).toEqual(["open", "decided"]);
    expect(sections[1]?.notes.map(({ kind }) => kind)).toEqual(["lastTime"]);
  });

  it("caps notes per section", () => {
    const notes = Array.from({ length: NOTES_PER_SECTION + 2 }, (_, index) => note(`n${index}`));
    const [opening] = buildSections({
      starts: [starts[0] ?? { id: "opening", heading: null, startMs: 0 }],
      items: [],
      echoes: [],
      anchoredNotes: new Map([["opening", notes]]),
    });

    expect(opening?.notes).toHaveLength(NOTES_PER_SECTION);
  });
});
