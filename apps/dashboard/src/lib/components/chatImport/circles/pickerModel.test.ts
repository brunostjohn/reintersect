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
  widened: new Set(),
  kind: null,
  asNew: null,
  notes: null,
  channels: [],
  folds: [],
  people: 0,
  privateSources: [],
  unwidened: [],
  ...overrides,
});

const ONE_CHANNEL = STORY_CHANNELS.slice(0, 1);

const PRIVATE_CHANNEL = STORY_CHANNELS.filter(({ isPrivate }) => isPrivate);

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

  it("gives proposed circles no visibility control while every channel is public", () => {
    expect(circleMenuActions(circle({ channels: ONE_CHANNEL, origin: "proposal" }), 3)).toEqual([
      "rename",
      "merge",
      "exclude",
    ]);
  });

  it("offers Make public for a proposed circle kept private by a private channel", () => {
    const proposal = { channels: PRIVATE_CHANNEL, privateSources: PRIVATE_CHANNEL };

    expect(
      circleMenuActions(
        circle({
          ...proposal,
          origin: "proposal",
          visibility: "private",
          unwidened: PRIVATE_CHANNEL,
        }),
        3,
      ),
    ).toEqual(["rename", "merge", "exclude", "makePublic"]);
    expect(circleMenuActions(circle({ ...proposal, origin: "proposal" }), 3)).toEqual([
      "rename",
      "merge",
      "exclude",
      "makePrivate",
    ]);
  });

  it("never offers General a visibility control", () => {
    expect(
      circleMenuActions(
        circle({
          channels: PRIVATE_CHANNEL,
          isGeneral: true,
          origin: "proposal",
          privateSources: PRIVATE_CHANNEL,
          unwidened: PRIVATE_CHANNEL,
        }),
        3,
      ),
    ).not.toContain("makePublic");
  });
});
