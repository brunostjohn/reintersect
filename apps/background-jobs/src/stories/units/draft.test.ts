import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { feedCursor, storyUnitOf, storyUnitPageOf } from "./draft.ts";
import { storyUnitTextHash } from "./text.ts";
import { StoryUnitEligibility } from "./types.ts";

const STARTED_AT = new Date("2026-10-01T09:00:00.000Z");

const LAST_ACTIVITY_AT = new Date("2026-10-02T09:00:00.000Z");

describe("storyUnitOf", () => {
  it("hashes the text, derives the gate columns and sorts the feature keys", () => {
    const unit = storyUnitOf({
      organizationId: "org1",
      kind: "conversation",
      sourceKey: "conv:post1",
      sourceId: "post1",
      gate: Option.some(circleStoryGate("team1")),
      eligibility: StoryUnitEligibility.Eligible(),
      text: "Pricing page launch",
      startedAt: STARTED_AT,
      lastActivityAt: LAST_ACTIVITY_AT,
      participantIds: ["m2", "m1", "m2"],
      entityKeys: ["project:pricing", "product:checkout", "project:pricing"],
      resourceKeys: ["linear:ENG-2", "github:pr-1"],
    });

    expect(unit.text).toBe("Pricing page launch");
    expect(unit.draft).toStrictEqual({
      organizationId: "org1",
      kind: "conversation",
      sourceKey: "conv:post1",
      sourceId: "post1",
      gateKey: "circle:team1",
      roomKey: "circle:team1",
      eligibility: StoryUnitEligibility.Eligible(),
      textHash: storyUnitTextHash("Pricing page launch"),
      startedAt: STARTED_AT,
      lastActivityAt: LAST_ACTIVITY_AT,
      participantIds: ["m1", "m2"],
      entityKeys: ["product:checkout", "project:pricing"],
      resourceKeys: ["github:pr-1", "linear:ENG-2"],
    });
  });
});

describe("storyUnitPageOf", () => {
  const rows = [
    { id: "a", at: new Date(1000) },
    { id: "b", at: new Date(2000) },
  ];

  it("advances the cursor to the last row and stays open on a full page", () => {
    const page = storyUnitPageOf({
      after: Option.none(),
      limit: 2,
      rows,
      units: [],
      cursorOf: ({ id, at }) => feedCursor(at, id),
    });

    expect(page.cursor).toStrictEqual(Option.some({ at: 2000, id: "b" }));
    expect(page.done).toBe(false);
  });

  it("keeps the previous cursor when the page is empty", () => {
    const after = Option.some({ at: 5000, id: "z" });
    const page = storyUnitPageOf({
      after,
      limit: 2,
      rows: Array.empty<{ readonly id: string; readonly at: Date }>(),
      units: [],
      cursorOf: ({ id, at }) => feedCursor(at, id),
    });

    expect(page.cursor).toStrictEqual(after);
    expect(page.done).toBe(true);
  });
});
