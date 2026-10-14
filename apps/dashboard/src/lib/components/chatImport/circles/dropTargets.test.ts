import type { DraftCircle } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { dropKey, dropTargetOf } from "./dropTargets";
import { entryKey } from "./workbenchView";

const CIRCLE: DraftCircle = {
  key: "design",
  name: "Design",
  emoji: "🎨",
  included: true,
  isGeneral: false,
  reason: null,
  existingTeamId: null,
  origin: "proposal",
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
};

describe("dropTargetOf", () => {
  it("takes drops on circles, Conversations and Stays in Slack, never on Worth a look or threads", () => {
    expect(dropTargetOf({ kind: "circle", circle: CIRCLE })).toEqual(
      Option.some({ kind: "circle", key: "design" }),
    );
    expect(dropTargetOf({ kind: "conversations", count: 2 })).toEqual(
      Option.some({ kind: "conversations" }),
    );
    expect(dropTargetOf({ kind: "staying", count: 4 })).toEqual(Option.some({ kind: "staying" }));
    expect(Option.isNone(dropTargetOf({ kind: "review", count: 3 }))).toBe(true);
    expect(Option.isNone(dropTargetOf({ kind: "threads", count: 2 }))).toBe(true);
  });

  it("keys a target the same way as its left pane entry", () => {
    const entry = { kind: "circle", circle: CIRCLE } as const;

    expect(Option.map(dropTargetOf(entry), dropKey)).toEqual(Option.some(entryKey(entry)));
    expect(dropKey({ kind: "staying" })).toBe(entryKey({ kind: "staying", count: 1 }));
  });
});
