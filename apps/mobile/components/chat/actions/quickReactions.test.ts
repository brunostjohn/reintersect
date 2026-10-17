/// <reference types="jest" />

import type { ReactionActor, ReactionGroup } from "@/components/reactions/reactionActors";
import { quickReactions, reactedWith } from "./quickReactions";

const VIEWER = "member-viewer";

const actor = (memberId: string, whole = true): ReactionActor => ({
  id: `reaction-${memberId}`,
  memberId,
  anchorKeys: whole ? [] : ["anchor-1"],
  hasWholeReaction: whole,
});

const group = (emoji: string, actors: ReactionActor[]): ReactionGroup => ({ emoji, actors });

describe("reactedWith", () => {
  it("is true for the viewer's whole-message reaction", () => {
    const reactions = [group("👍", [actor("member-kai"), actor(VIEWER)])];

    expect(reactedWith({ reactions, emoji: "👍", memberId: VIEWER })).toBe(true);
  });

  it("ignores someone else's reaction with the same emoji", () => {
    const reactions = [group("👍", [actor("member-kai")])];

    expect(reactedWith({ reactions, emoji: "👍", memberId: VIEWER })).toBe(false);
  });

  it("ignores the viewer's reaction to a text selection", () => {
    const reactions = [group("👍", [actor(VIEWER, false)])];

    expect(reactedWith({ reactions, emoji: "👍", memberId: VIEWER })).toBe(false);
  });
});

describe("quickReactions", () => {
  it("offers the web's quick set in order and marks the viewer's picks", () => {
    const reactions = [group("🎉", [actor(VIEWER)]), group("👍", [actor("member-kai")])];

    expect(quickReactions(reactions, VIEWER)).toEqual([
      { emoji: "❤️", reacted: false },
      { emoji: "👍", reacted: false },
      { emoji: "😂", reacted: false },
      { emoji: "🎉", reacted: true },
      { emoji: "👀", reacted: false },
    ]);
  });
});
