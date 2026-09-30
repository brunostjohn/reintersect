import type { CallMoment } from "$lib/components/calls/types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  freshNotes,
  noteAddressee,
  provideTileNotes,
  TILE_NOTE_MS,
  tileNoteLabel,
  useTileNote,
} from "./tileNotes.svelte";

const contexts = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  setContext: (key: unknown, value: unknown) => {
    contexts.set(key, value);
    return value;
  },
  getContext: (key: unknown) => contexts.get(key),
}));

const note = (id: string, atMs: number, overrides: Partial<CallMoment> = {}): CallMoment => ({
  id,
  kind: "note",
  atMs,
  seq: 4,
  participantIdentity: "member:m1",
  name: "Grace Hopper",
  text: "Note for Fabia: the pricing page needs the new tiers.",
  mentionedMemberId: "member-fabia",
  ...overrides,
});

const ORIGIN_MS = Date.UTC(2026, 8, 28, 15, 0);

afterEach(() => {
  contexts.clear();
  vi.useRealTimers();
});

describe("noteAddressee", () => {
  it.each([
    ["Note for Fabia: the pricing page needs the new tiers.", "Fabia"],
    ["Okay, message for Nadia, billing is frozen.", "Nadia"],
    ["please tell Alan the deck is ready", "Alan"],
    ["Can you let Priya know we moved it", "Priya"],
    ["we should leave a note for austin because he should check out the calls feature", "Austin"],
    ["Let me think, drop a note for Nadia that billing is frozen", "Nadia"],
  ])("finds the addressee in %s", (text, name) => {
    expect(noteAddressee(text)).toBe(name);
  });

  it.each(["note for later: ship it", "remind me to send it", "tell them we moved it"])(
    "has no name in %s",
    (text) => {
      expect(noteAddressee(text)).toBeNull();
    },
  );
});

describe("tileNoteLabel", () => {
  it("says a note was heard, for whom when the name is known", () => {
    expect(tileNoteLabel("Austin")).toBe("Heard a note for Austin");
    expect(tileNoteLabel(null)).toBe("Heard a note");
  });
});

describe("freshNotes", () => {
  const MOUNTED_MS = ORIGIN_MS + 50_000;

  it("shows only notes that just arrived and were said after this client mounted", () => {
    const known = note("known", 55_000);
    const fresh = note("fresh", 60_000);
    const beforeMount = note("before-mount", 45_000);
    const stale = note("stale", 51_000);
    const agreement = note("agreement", 60_000, { kind: "agreement" });

    expect(
      freshNotes({
        previous: [known],
        current: [known, beforeMount, stale, fresh, agreement],
        originMs: ORIGIN_MS,
        mountedAtMs: MOUNTED_MS,
        nowMs: ORIGIN_MS + 67_000,
      }).map(({ id }) => id),
    ).toEqual(["fresh"]);
  });

  it("never flashes a note the room replays on connect, however recent it was", () => {
    const replayed = note("replayed", 48_000);

    expect(
      freshNotes({
        previous: [],
        current: [replayed],
        originMs: ORIGIN_MS,
        mountedAtMs: MOUNTED_MS,
        nowMs: MOUNTED_MS + 500,
      }),
    ).toEqual([]);
  });

  it("shows nothing without the call's timeline", () => {
    expect(
      freshNotes({
        previous: [],
        current: [note("a", 60_000)],
        originMs: null,
        mountedAtMs: MOUNTED_MS,
        nowMs: MOUNTED_MS,
      }),
    ).toEqual([]);
  });
});

describe("provideTileNotes", () => {
  it("puts the pill on the speaker's tile for a moment, never for seeded or replayed notes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(ORIGIN_MS + 60_000);

    const room = $state<{ moments: readonly CallMoment[]; timelineOriginMs: number }>({
      moments: [note("seeded", 1000)],
      timelineOriginMs: ORIGIN_MS,
    });
    const cleanup = $effect.root(() => {
      provideTileNotes(() => room);
    });
    const speaker = useTileNote(() => "member:m1");

    flushSync();

    expect(speaker.current).toBeNull();

    room.moments = [...room.moments, note("replayed", 58_000)];
    flushSync();

    expect(speaker.current).toBeNull();

    vi.advanceTimersByTime(4000);
    room.moments = [...room.moments, note("live", 63_500)];
    flushSync();

    expect(speaker.current).toEqual({ id: "live", label: "Heard a note for Fabia" });
    expect(useTileNote(() => "member:m2").current).toBeNull();

    vi.advanceTimersByTime(TILE_NOTE_MS);

    expect(speaker.current).toBeNull();
    cleanup();
  });

  it("has no note without a provider", () => {
    expect(useTileNote(() => "member:m1").current).toBeNull();
  });
});
