import type { BoardColumn } from "./boardColumns";
import type { BoardDrag } from "./boardDrag";
import { describe, expect, it } from "vitest";
import { boardItem } from "./boardColumns";
import {
  dragOver,
  EDGE_STEP_MAX_PX,
  EDGE_ZONE_PX,
  edgeStep,
  laneDropState,
  laneEntries,
  nearestLane,
  slotIndex,
  slotLane,
} from "./boardDrag";
import { STORY_ADA, storyCard } from "./boardStoryFixtures";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const item = (id: string, minutes: number) =>
  boardItem(
    storyCard({
      id,
      title: id,
      phase: "agreed",
      whereStands: null,
      people: [STORY_ADA],
      minutes,
      messages: 4,
    }),
    CONTEXT,
  );

const PRICING = item("pricing", 56);

const STARTED: BoardDrag = {
  postId: "post-pricing",
  from: "agreed",
  over: "agreed",
  height: 72,
  phase: "dragging",
};

const column = (key: BoardColumn["phase"], items: BoardColumn["items"]): BoardColumn => ({
  key,
  phase: key,
  statusId: null,
  label: null,
  items,
});

const postIds = (entries: ReturnType<typeof laneEntries>) =>
  entries.map(({ item: entry, lifted }) => (lifted ? `[${entry.card.postId}]` : entry.card.postId));

describe("dragOver", () => {
  it("tracks the lane under the pointer and keeps the same state when nothing changed", () => {
    expect(dragOver(STARTED, "doing")).toEqual({ ...STARTED, over: "doing" });
    expect(dragOver(STARTED, "agreed")).toBe(STARTED);
    expect(dragOver(null, "doing")).toBeNull();
  });
});

describe("laneDropState", () => {
  const doing = { key: "doing", phase: "doing" as const };
  const decided = { key: "decided", phase: "decided" as const };

  it("highlights the lane under the pointer", () => {
    expect(laneDropState({ drag: dragOver(STARTED, "doing"), item: PRICING, column: doing })).toBe(
      "target",
    );
    expect(laneDropState({ drag: dragOver(STARTED, "done"), item: PRICING, column: doing })).toBe(
      "idle",
    );
  });

  it("stays quiet over the card's own lane, while settling, and when nothing is dragged", () => {
    const own = { key: "agreed", phase: "agreed" as const };
    const settling = { ...STARTED, over: "doing", phase: "settling" as const };

    expect(laneDropState({ drag: STARTED, item: PRICING, column: own })).toBe("idle");
    expect(laneDropState({ drag: settling, item: PRICING, column: doing })).toBe("idle");
    expect(laneDropState({ drag: null, item: null, column: doing })).toBe("idle");
  });

  it("refuses Decided for a conversation without a Decision", () => {
    expect(
      laneDropState({ drag: dragOver(STARTED, "decided"), item: PRICING, column: decided }),
    ).toBe("blocked");
  });
});

describe("slotLane", () => {
  const columns = [
    { key: "agreed", phase: "agreed" as const },
    { key: "doing", phase: "doing" as const },
    { key: "decided", phase: "decided" as const },
  ];

  it("puts the slot in the lane under the pointer", () => {
    expect(slotLane({ drag: { ...STARTED, over: "doing" }, item: PRICING, columns })).toBe("doing");
  });

  it("keeps the slot at home over a lane that refuses the card or outside the board", () => {
    expect(slotLane({ drag: { ...STARTED, over: "decided" }, item: PRICING, columns })).toBe(
      "agreed",
    );
    expect(slotLane({ drag: { ...STARTED, over: null }, item: PRICING, columns })).toBe("agreed");
  });
});

describe("slotIndex", () => {
  it("lands the card where the lane's recency order puts it", () => {
    const lane = [item("newest", 5), item("older", 120), item("oldest", 600)];

    expect(slotIndex(lane, item("dragged", 1))).toBe(0);
    expect(slotIndex(lane, item("dragged", 60))).toBe(1);
    expect(slotIndex(lane, item("dragged", 6000))).toBe(3);
  });
});

describe("laneEntries", () => {
  const home = column("agreed", [item("launch-day", 10), PRICING, item("tweets", 90)]);
  const doing = column("doing", [item("saml", 22), item("demo", 300)]);

  it("shows the lane as is when nothing is dragged", () => {
    expect(postIds(laneEntries({ column: home, drag: null, item: null, slotLane: null }))).toEqual([
      "post-launch-day",
      "post-pricing",
      "post-tweets",
    ]);
  });

  it("turns the card into its own slot while it hovers home", () => {
    expect(
      postIds(laneEntries({ column: home, drag: STARTED, item: PRICING, slotLane: "agreed" })),
    ).toEqual(["post-launch-day", "[post-pricing]", "post-tweets"]);
  });

  it("closes the gap at home and opens a slot in the target lane", () => {
    const over = dragOver(STARTED, "doing");

    expect(
      postIds(laneEntries({ column: home, drag: over, item: PRICING, slotLane: "doing" })),
    ).toEqual(["post-launch-day", "post-tweets"]);
    expect(
      postIds(laneEntries({ column: doing, drag: over, item: PRICING, slotLane: "doing" })),
    ).toEqual(["post-saml", "[post-pricing]", "post-demo"]);
  });

  it("hands an untouched lane the same entries for every drag update", () => {
    const untouched = column("done", [item("retro", 40)]);
    const restingEntries = laneEntries({
      column: untouched,
      drag: null,
      item: null,
      slotLane: null,
    });

    expect(
      laneEntries({ column: untouched, drag: STARTED, item: PRICING, slotLane: "agreed" }),
    ).toBe(restingEntries);
    expect(
      laneEntries({
        column: untouched,
        drag: dragOver(STARTED, "doing"),
        item: PRICING,
        slotLane: "doing",
      }),
    ).toBe(restingEntries);
  });

  it("keeps one slot once the move lands in the target lane's data", () => {
    const landed = column("doing", [item("saml", 22), PRICING, item("demo", 300)]);
    const settling = { ...STARTED, over: "doing", phase: "settling" as const };

    expect(
      postIds(laneEntries({ column: landed, drag: settling, item: PRICING, slotLane: "doing" })),
    ).toEqual(["post-saml", "[post-pricing]", "post-demo"]);
  });
});

describe("nearestLane", () => {
  const bounds = { left: 0, right: 600, top: 100, bottom: 700 };
  const lanes = [
    { key: "discussing", left: 16, right: 288 },
    { key: "agreed", left: 296, right: 568 },
    { key: "doing", left: 576, right: 848 },
  ];

  it("picks the lane the pointer is over, measured in the same client space", () => {
    expect(nearestLane({ lanes, bounds, point: { x: 120, y: 300 } })).toBe("discussing");
    expect(nearestLane({ lanes, bounds, point: { x: 400, y: 300 } })).toBe("agreed");
  });

  it("holds the nearest lane in the gap between lanes", () => {
    expect(nearestLane({ lanes, bounds, point: { x: 290, y: 300 } })).toBe("discussing");
    expect(nearestLane({ lanes, bounds, point: { x: 294, y: 300 } })).toBe("agreed");
  });

  it("only targets the visible part of a lane scrolled past the edge", () => {
    expect(nearestLane({ lanes, bounds, point: { x: 590, y: 300 } })).toBe("doing");
    expect(nearestLane({ lanes, bounds, point: { x: 620, y: 300 } })).toBe("doing");
  });

  it("lets go once the pointer leaves the board", () => {
    expect(nearestLane({ lanes, bounds, point: { x: 900, y: 300 } })).toBeNull();
    expect(nearestLane({ lanes, bounds, point: { x: 300, y: 10 } })).toBeNull();
  });
});

describe("edgeStep", () => {
  it("scrolls toward an edge faster the closer the pointer gets", () => {
    expect(edgeStep(0, 600, 300)).toBe(0);
    expect(edgeStep(0, 600, EDGE_ZONE_PX / 2)).toBe(-EDGE_STEP_MAX_PX / 2);
    expect(edgeStep(0, 600, 0)).toBe(-EDGE_STEP_MAX_PX);
    expect(edgeStep(0, 600, 600 - EDGE_ZONE_PX / 2)).toBe(EDGE_STEP_MAX_PX / 2);
    expect(edgeStep(0, 600, 640)).toBe(EDGE_STEP_MAX_PX);
  });
});
