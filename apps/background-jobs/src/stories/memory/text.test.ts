import type { StoryMemorySteer } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { editAnchor } from "#stories/edits/text";
import { editEmptiesBlock, steerFactText } from "./text.ts";

const BEFORE = "Ship it Friday. Ana owns the rollout.";
const AFTER = "Ship it Monday. Ana owns the rollout.";

const steerOf = (overrides: Partial<StoryMemorySteer>): StoryMemorySteer => ({
  id: "edit:story-1-b1-1",
  organizationId: "org-1",
  storyId: "story-1",
  kind: "edit",
  memberId: "member-1",
  gateKey: "story",
  blockId: "b1",
  region: "body",
  anchor: null,
  instruction: null,
  beforeText: null,
  afterText: null,
  createdAt: new Date("2026-10-24T09:00:00.000Z"),
  ...overrides,
});

const correction = (overrides: Partial<StoryMemorySteer> = {}) =>
  steerOf({
    beforeText: BEFORE,
    afterText: AFTER,
    anchor: Option.getOrNull(
      editAnchor({ before: Option.some(BEFORE), after: Option.some(AFTER) }),
    ),
    ...overrides,
  });

const factOf = (steer: StoryMemorySteer, title = "Launch") =>
  steerFactText({ steer, title, given: Option.none() });

describe("steerFactText", () => {
  it("keeps the sentence a person corrected under the story's title", () => {
    expect(factOf(correction())).toStrictEqual(Option.some("Launch: Ship it Monday."));
  });

  it("keeps the whole passage when the edit has no usable anchor", () => {
    expect(factOf(correction({ anchor: null }))).toStrictEqual(Option.some(`Launch: ${AFTER}`));
    expect(
      factOf(correction({ anchor: { exact: "Tuesday", prefix: "", suffix: "", start: 8 } })),
    ).toStrictEqual(Option.some(`Launch: ${AFTER}`));
  });

  it("writes the fact on its own when the story has no title", () => {
    expect(factOf(correction(), "  ")).toStrictEqual(Option.some("Ship it Monday."));
  });

  it("remembers nothing from an edit that leaves the words alone", () => {
    expect(
      factOf(steerOf({ beforeText: BEFORE, afterText: `  ${BEFORE.replace(" ", "  ")}` })),
    ).toStrictEqual(Option.none());
  });

  it("remembers nothing from a deleted passage, a rename or a live block", () => {
    expect(factOf(correction({ afterText: null }))).toStrictEqual(Option.none());
    expect(factOf(correction({ region: "title" }))).toStrictEqual(Option.none());
    expect(factOf(correction({ region: "live" }))).toStrictEqual(Option.none());
  });

  it("remembers what a person told the agent about a passage or the story", () => {
    expect(
      factOf(steerOf({ kind: "highlight", instruction: "The vendor is Acme, not Globex." })),
    ).toStrictEqual(Option.some("Launch: The vendor is Acme, not Globex."));
    expect(
      factOf(steerOf({ kind: "prompt", instruction: "Pricing stays flat until March." })),
    ).toStrictEqual(Option.some("Launch: Pricing stays flat until March."));
    expect(factOf(steerOf({ kind: "highlight", instruction: "   " }))).toStrictEqual(Option.none());
  });

  it("remembers nothing from steers that carry no words of their own", () => {
    expect(factOf(steerOf({ kind: "sourceAdded", afterText: AFTER }))).toStrictEqual(Option.none());
    expect(factOf(steerOf({ kind: "rename", instruction: "Launch" }))).toStrictEqual(Option.none());
  });

  it("uses a distilled fact in place of the steer's own words", () => {
    expect(
      steerFactText({
        steer: correction(),
        title: "Launch",
        given: Option.some("The launch ships on Monday."),
      }),
    ).toStrictEqual(Option.some("Launch: The launch ships on Monday."));
    expect(
      steerFactText({
        steer: steerOf({ kind: "guidanceEdit" }),
        title: "Launch",
        given: Option.some("Ana owns the rollout."),
      }),
    ).toStrictEqual(Option.some("Launch: Ana owns the rollout."));
    expect(
      steerFactText({ steer: correction(), title: "Launch", given: Option.some("  ") }),
    ).toStrictEqual(Option.none());
  });

  it("keeps a secret value out of the remembered correction", () => {
    const fact = factOf(
      steerOf({
        kind: "highlight",
        instruction: "Staging reads postgres://app:S3cr3tP4ss@db.internal:5432/staging now.",
      }),
    );

    expect(Option.exists(fact, (text) => text.includes("S3cr3tP4ss"))).toBe(false);
  });
});

describe("editEmptiesBlock", () => {
  it("spots an edit that deletes or blanks a passage", () => {
    expect(editEmptiesBlock(correction({ afterText: null }))).toBe(true);
    expect(editEmptiesBlock(correction({ afterText: "   " }))).toBe(true);
  });

  it("ignores a passage that still has words, a title, or a steer that isn't an edit", () => {
    expect(editEmptiesBlock(correction())).toBe(false);
    expect(editEmptiesBlock(correction({ afterText: null, region: "title" }))).toBe(false);
    expect(editEmptiesBlock(steerOf({ kind: "highlight" }))).toBe(false);
  });
});
