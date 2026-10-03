import type { DraftCircle } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  clampIndex,
  entryKey,
  navEntries,
  navSections,
  navSlots,
  resolveView,
} from "./workbenchView";

const circle = (key: string, overrides: Partial<DraftCircle> = {}): DraftCircle => ({
  key,
  name: key,
  emoji: "💬",
  included: true,
  isGeneral: false,
  reason: null,
  existingTeamId: null,
  origin: "proposal",
  visibility: "public",
  channels: [],
  folds: [],
  people: 0,
  ...overrides,
});

const CIRCLES = [circle("general", { isGeneral: true }), circle("platform"), circle("design")];

describe("navSections", () => {
  it("pins General and Worth a look above the circles", () => {
    const sections = navSections({
      circles: CIRCLES,
      flagged: 3,
      conversations: 2,
      leftInSlack: 9,
      pinnedFirst: false,
    });

    expect(sections.top.map(entryKey)).toEqual(["circle:general", "review"]);
    expect(sections.circles.map(entryKey)).toEqual(["circle:platform", "circle:design"]);
    expect(sections.bottom.map(entryKey)).toEqual(["conversations", "slack"]);
  });

  it("pins every destination above the circles on the single-pane layout", () => {
    const sections = navSections({
      circles: CIRCLES,
      flagged: 3,
      conversations: 2,
      leftInSlack: 9,
      pinnedFirst: true,
    });

    expect(sections.top.map(entryKey)).toEqual([
      "circle:general",
      "review",
      "conversations",
      "slack",
    ]);
    expect(sections.bottom).toEqual([]);
    expect(navSlots(sections, true).map(({ kind }) => kind)).toEqual([
      "circle",
      "review",
      "conversations",
      "slack",
      "circle",
      "circle",
      "create",
    ]);
  });

  it("drops every destination that has nothing in it", () => {
    const sections = navSections({
      circles: CIRCLES,
      flagged: 0,
      conversations: 0,
      leftInSlack: 0,
      pinnedFirst: false,
    });

    expect(navEntries(sections).map(entryKey)).toEqual([
      "circle:general",
      "circle:platform",
      "circle:design",
    ]);
  });
});

describe("resolveView", () => {
  const entries = navEntries(
    navSections({
      circles: CIRCLES,
      flagged: 0,
      conversations: 2,
      leftInSlack: 9,
      pinnedFirst: false,
    }),
  );

  it("keeps a view that is still there", () => {
    expect(resolveView({ kind: "slack" }, entries)).toEqual(Option.some({ kind: "slack" }));
    expect(resolveView({ kind: "circle", key: "design" }, entries)).toEqual(
      Option.some({ kind: "circle", key: "design" }),
    );
  });

  it("falls back to the first entry when the view is gone or was never chosen", () => {
    const general = Option.some({ kind: "circle", key: "general" });

    expect(resolveView(null, entries)).toEqual(general);
    expect(resolveView({ kind: "review" }, entries)).toEqual(general);
    expect(resolveView({ kind: "circle", key: "merged-away" }, entries)).toEqual(general);
  });

  it("opens on Worth a look when there are placements to check", () => {
    const flagged = navEntries(
      navSections({
        circles: CIRCLES,
        flagged: 3,
        conversations: 2,
        leftInSlack: 9,
        pinnedFirst: false,
      }),
    );
    const review = Option.some({ kind: "review" });

    expect(resolveView(null, flagged)).toEqual(review);
    expect(resolveView({ kind: "circle", key: "merged-away" }, flagged)).toEqual(review);
    expect(resolveView({ kind: "slack" }, flagged)).toEqual(Option.some({ kind: "slack" }));
  });

  it("has nothing to show without entries", () => {
    expect(resolveView({ kind: "slack" }, [])).toEqual(Option.none());
  });
});

describe("clampIndex", () => {
  it("keeps an index inside a list that shrank", () => {
    expect(clampIndex(6, 7)).toBe(6);
    expect(clampIndex(6, 4)).toBe(3);
    expect(clampIndex(-1, 4)).toBe(0);
    expect(clampIndex(2, 0)).toBe(0);
  });
});
