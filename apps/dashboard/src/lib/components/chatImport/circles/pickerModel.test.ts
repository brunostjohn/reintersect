import type { DraftCircle } from "./types";
import { describe, expect, it } from "vitest";
import { STORY_CHANNELS } from "./circlesStoryFixtures";
import { circleMenuActions } from "./pickerModel";

const circle = (overrides: Partial<DraftCircle> = {}): DraftCircle => ({
  key: "launch",
  name: "Launch",
  emoji: "💬",
  included: true,
  isGeneral: false,
  reason: null,
  existingTeamId: null,
  origin: "user",
  visibility: "public",
  channels: [],
  folds: [],
  people: 0,
  ...overrides,
});

const ONE_CHANNEL = STORY_CHANNELS.slice(0, 1);

describe("circleMenuActions", () => {
  it("offers the header actions for a hand-made circle with channels", () => {
    expect(circleMenuActions(circle({ channels: ONE_CHANNEL }), 3)).toEqual([
      "rename",
      "merge",
      "exclude",
      "makePrivate",
    ]);
    expect(circleMenuActions(circle({ channels: ONE_CHANNEL, included: false }), 3)).toEqual([
      "rename",
      "include",
      "makePrivate",
    ]);
    expect(circleMenuActions(circle({ channels: ONE_CHANNEL }), 1)).toEqual([
      "rename",
      "exclude",
      "makePrivate",
    ]);
  });

  it("offers renaming, visibility and removing for an empty circle", () => {
    expect(circleMenuActions(circle(), 3)).toEqual(["rename", "makePrivate", "remove"]);
    expect(circleMenuActions(circle({ visibility: "private" }), 3)).toEqual([
      "rename",
      "makePublic",
      "remove",
    ]);
  });

  it("gives proposed circles no visibility control", () => {
    expect(circleMenuActions(circle({ channels: ONE_CHANNEL, origin: "proposal" }), 3)).toEqual([
      "rename",
      "merge",
      "exclude",
    ]);
  });
});
