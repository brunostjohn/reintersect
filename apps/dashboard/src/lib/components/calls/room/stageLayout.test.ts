import type { Track } from "livekit-client";
import { describe, expect, it } from "vitest";
import { makeParticipants } from "$lib/components/calls/stories/fixtures";
import { computeGridShape, computeStageLayout, FILMSTRIP_SIZE } from "./stageLayout";

const VIEWPORT = { width: 1280, height: 720 };

const layout = (options: Partial<Parameters<typeof computeStageLayout>[0]> = {}) =>
  computeStageLayout({
    participants: makeParticipants(4),
    screenShare: null,
    pinnedIdentity: null,
    localIdentity: "member:self",
    page: 0,
    viewport: VIEWPORT,
    ...options,
  });

describe("computeStageLayout", () => {
  it("puts the pinned participant first and the local participant last", () => {
    const result = layout({ pinnedIdentity: "member:story-2" });

    expect(result.mode).toBe("grid");
    expect(result.tiles.map(({ identity }) => identity)).toEqual([
      "member:story-2",
      "member:story-1",
      "member:story-3",
      "member:self",
    ]);
  });

  it("pages at twelve with an overflow count", () => {
    const participants = makeParticipants(17);
    const first = layout({ participants });
    const second = layout({ participants, page: 1 });

    expect(first.tiles).toHaveLength(12);
    expect(first.pageCount).toBe(2);
    expect(first.overflowCount).toBe(5);
    expect(second.tiles).toHaveLength(5);
    expect(second.tiles.at(-1)?.identity).toBe("member:self");
    expect(layout({ participants, page: 9 }).page).toBe(1);
  });

  it("promotes an off-page speaker over the last non-local tile", () => {
    const participants = makeParticipants(17).map((participant) =>
      participant.identity === "member:story-15"
        ? { ...participant, isSpeaking: true }
        : participant,
    );
    const result = layout({ participants });

    expect(result.tiles.map(({ identity }) => identity)).toContain("member:story-15");
    expect(result.tiles.at(-1)?.identity).toBe("member:story-15");
    expect(result.tiles.map(({ identity }) => identity)).not.toContain("member:story-12");
  });

  it("does not promote a speaker that is already on the page", () => {
    const participants = makeParticipants(5).map((participant, index) =>
      index === 2 ? { ...participant, isSpeaking: true } : participant,
    );

    expect(layout({ participants }).tiles.map(({ identity }) => identity)).toEqual(
      layout({ participants: makeParticipants(5) }).tiles.map(({ identity }) => identity),
    );
  });

  it("switches to spotlight with a capped filmstrip while someone shares", () => {
    const participants = makeParticipants(10).map((participant, index) =>
      index === 7 ? { ...participant, isSpeaking: true } : participant,
    );
    const result = layout({
      participants,
      pinnedIdentity: "member:story-4",
      screenShare: { identity: "member:story-1", track: {} as Track },
    });

    expect(result.mode).toBe("spotlight");
    expect(result.filmstrip).toHaveLength(FILMSTRIP_SIZE);
    expect(result.filmstrip.map(({ identity }) => identity).slice(0, 2)).toEqual([
      "member:story-4",
      "member:story-7",
    ]);
    expect(result.overflowCount).toBe(4);
  });
});

describe("computeGridShape", () => {
  it.each([
    [1, { width: 1280, height: 720 }, 1],
    [2, { width: 1280, height: 720 }, 2],
    [4, { width: 1280, height: 720 }, 2],
    [2, { width: 400, height: 800 }, 1],
    [12, { width: 1600, height: 900 }, 4],
  ])("fits %i tiles", (count, viewport, cols) => {
    expect(computeGridShape({ count, viewport }).cols).toBe(cols);
  });

  it("falls back to a square grid without a measured viewport", () => {
    expect(computeGridShape({ count: 5, viewport: { width: 0, height: 0 } })).toEqual({
      cols: 3,
      rows: 2,
    });
  });
});
