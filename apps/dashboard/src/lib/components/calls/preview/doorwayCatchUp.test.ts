import { describe, expect, it } from "vitest";
import {
  CATCH_UP_SELF_MEMBER_ID,
  LIVE_FIXTURES,
  STORY_HEADLINE,
} from "$lib/components/calls/stage/live/catchUpFixtures";
import { doorwayCatchUp, doorwayStillOpen } from "./doorwayCatchUp";

describe("doorwayCatchUp", () => {
  it("has nothing to show without a headline or a line", () => {
    expect(doorwayCatchUp(LIVE_FIXTURES.nothingMissed, CATCH_UP_SELF_MEMBER_ID)).toBeNull();
    expect(doorwayCatchUp(LIVE_FIXTURES.notListened, CATCH_UP_SELF_MEMBER_ID)).toBeNull();
  });

  it("shows the headline on its own", () => {
    expect(doorwayCatchUp(LIVE_FIXTURES.headlineOnly, CATCH_UP_SELF_MEMBER_ID)).toEqual({
      headline: STORY_HEADLINE,
      lines: [],
      listened: true,
    });
  });

  it("covers the whole call so far, the viewer's mention first", () => {
    const catchUp = doorwayCatchUp(LIVE_FIXTURES.fiveLines, CATCH_UP_SELF_MEMBER_ID);

    expect(catchUp?.lines).toHaveLength(5);
    expect(catchUp?.lines[0]).toMatchObject({ kind: "mention", mine: true });
  });

  it("leaves out a mention of someone else", () => {
    const catchUp = doorwayCatchUp(LIVE_FIXTURES.fiveLines, "member-someone-else");

    expect(catchUp?.lines.map(({ kind }) => kind)).not.toContain("mention");
  });

  it("leads with a note for the viewer", () => {
    const catchUp = doorwayCatchUp(LIVE_FIXTURES.noteForYou, CATCH_UP_SELF_MEMBER_ID);

    expect(catchUp?.lines[0]).toMatchObject({ kind: "note", mine: true });
  });
});

describe("doorwayStillOpen", () => {
  it("counts what is still open from last time", () => {
    expect(doorwayStillOpen(LIVE_FIXTURES.stillOpenOnly)).toBe(3);
    expect(doorwayStillOpen(LIVE_FIXTURES.fiveLinesStillOpen)).toBe(2);
    expect(doorwayStillOpen(LIVE_FIXTURES.allCovered)).toBe(0);
    expect(doorwayStillOpen(LIVE_FIXTURES.fiveLines)).toBe(0);
  });
});
