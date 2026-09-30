import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  NORTHWIND,
  NORTHWIND_HISTORY_ONLY,
  NORTHWIND_OVERDUE,
  STORY_ALEX_IDENTITY,
  STORY_CALL_RELATIONSHIPS,
  STORY_PRIYA_IDENTITY,
  STORY_VIEWER_MEMBER_ID,
} from "./relationshipFixtures";
import {
  doorwayLineCount,
  doorwayRelationship,
  guestCard,
  promiseMeta,
  scheduleGuestLines,
  scheduleLineText,
  talkText,
} from "./relationshipModel";

describe("scheduleGuestLines", () => {
  it("gives a known guest one line with the last call and what they still owe", () => {
    const lines = scheduleGuestLines(
      [NORTHWIND_OVERDUE],
      ["Alex@Northwind.example", "new@elsewhere.example"],
    );

    expect(lines).toStrictEqual([
      {
        email: "Alex@Northwind.example",
        name: "Alex Kim",
        lastSpokeAt: Date.UTC(2026, 8, 2, 12),
        promise: NORTHWIND_OVERDUE.theirPromises[0],
      },
    ]);
    expect(lines[0] && scheduleLineText(lines[0])).toBe(
      "Last spoke Sep 2 · Overdue: Alex will send the SOC 2 Type II report",
    );
  });

  it("drops the promise part when nothing is owed and ignores strangers", () => {
    const [line] = scheduleGuestLines([NORTHWIND_HISTORY_ONLY], ["alex@northwind.example"]);

    expect(line && scheduleLineText(line)).toBe("Last spoke Sep 2");
    expect(scheduleGuestLines([NORTHWIND], ["someone@elsewhere.example"])).toStrictEqual([]);
  });
});

describe("doorwayRelationship", () => {
  it("picks the last call and one promise each way", () => {
    const doorway = Option.getOrThrow(doorwayRelationship([NORTHWIND_OVERDUE]));

    expect(doorway).toStrictEqual({
      name: "Northwind",
      lastCall: NORTHWIND.lastCall,
      theirs: NORTHWIND_OVERDUE.theirPromises[0],
      ours: NORTHWIND.ourPromises[0],
    });
    expect(doorwayLineCount(doorway)).toBe(3);
    expect(doorwayRelationship([])).toStrictEqual(Option.none());
  });
});

describe("guestCard", () => {
  it("puts the viewer first and keeps the facts for the guest's company", () => {
    const card = Option.getOrThrow(
      guestCard({
        relationships: STORY_CALL_RELATIONSHIPS,
        identity: STORY_ALEX_IDENTITY,
        viewerMemberId: STORY_VIEWER_MEMBER_ID,
      }),
    );

    expect(card.talks.map(({ you, count }) => ({ you, count }))).toStrictEqual([
      { you: true, count: 1 },
      { you: false, count: 3 },
    ]);
    expect(card.talks.map((talk) => talkText(talk, card.name))).toStrictEqual([
      "You've talked to Alex once",
      "Grace has talked to Alex 3 times",
    ]);
    expect(card.company).toBe("Northwind");
    expect(card.theirs.map(promiseMeta)).toStrictEqual(["Overdue", "Oct 6"]);
  });

  it("has nothing for a guest the circle has not met", () => {
    expect(
      guestCard({
        relationships: STORY_CALL_RELATIONSHIPS,
        identity: STORY_PRIYA_IDENTITY,
        viewerMemberId: STORY_VIEWER_MEMBER_ID,
      }),
    ).toStrictEqual(Option.none());
    expect(
      guestCard({ relationships: undefined, identity: STORY_ALEX_IDENTITY, viewerMemberId: null }),
    ).toStrictEqual(Option.none());
  });
});
