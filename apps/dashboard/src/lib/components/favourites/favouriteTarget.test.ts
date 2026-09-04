import type { FavouriteRow } from "./favouriteTarget";
import { describe, expect, it } from "vitest";
import {
  favouriteTargetKey,
  favouriteTargetOf,
  hasResolvedTarget,
  moveIntent,
  reorderIndexes,
  rowMatchesTarget,
} from "./favouriteTarget";

const row = (id: string, position: string, columns: Partial<FavouriteRow> = {}) =>
  ({
    id,
    position,
    teamId: null,
    personId: null,
    memberAgentConversationId: null,
    ...columns,
  }) as FavouriteRow;

const rows = [row("first", "a0"), row("second", "a1"), row("third", "a2")];

describe("favouriteTargetKey", () => {
  it("prefixes the target id with its kind", () => {
    expect(favouriteTargetKey({ _tag: "team", teamId: "t1" })).toBe("team:t1");
    expect(favouriteTargetKey({ _tag: "person", personId: "m1" })).toBe("person:m1");
    expect(favouriteTargetKey({ _tag: "conversation", conversationId: "c1" })).toBe(
      "conversation:c1",
    );
  });
});

describe("rowMatchesTarget", () => {
  it("compares the foreign key column that belongs to the target kind", () => {
    const teamRow = row("f", "a0", { teamId: "t1" });

    expect(rowMatchesTarget(teamRow, { _tag: "team", teamId: "t1" })).toBe(true);
    expect(rowMatchesTarget(teamRow, { _tag: "person", personId: "t1" })).toBe(false);
    expect(
      rowMatchesTarget(row("g", "a0", { memberAgentConversationId: "c1" }), {
        _tag: "conversation",
        conversationId: "c1",
      }),
    ).toBe(true);
  });
});

describe("hasResolvedTarget", () => {
  it("requires the related target to be present", () => {
    expect(hasResolvedTarget(row("f", "a0", { teamId: "t1" }))).toBe(false);
    expect(
      hasResolvedTarget(
        row("f", "a0", {
          memberAgentConversation: { id: "c1" } as FavouriteRow["memberAgentConversation"],
        }),
      ),
    ).toBe(true);
  });
});

describe("moveIntent", () => {
  it("moves a row before its previous neighbour", () => {
    const intent = moveIntent({ rows, id: "third", direction: "up" });

    expect(intent?.beforeId).toBe("first");
    expect(intent?.afterId).toBe("second");
    expect(intent !== null && intent.position > "a0" && intent.position < "a1").toBe(true);
  });

  it("moves a row after its next neighbour", () => {
    const intent = moveIntent({ rows, id: "first", direction: "down" });

    expect(intent?.beforeId).toBe("second");
    expect(intent?.afterId).toBe("third");
  });

  it("returns null at the list edges and for unknown rows", () => {
    expect(moveIntent({ rows, id: "first", direction: "up" })).toBeNull();
    expect(moveIntent({ rows, id: "third", direction: "down" })).toBeNull();
    expect(moveIntent({ rows, id: "missing", direction: "up" })).toBeNull();
  });
});

describe("favouriteTargetOf", () => {
  it("rebuilds the tagged target from whichever foreign key is set", () => {
    expect(favouriteTargetOf(row("a", "a0", { teamId: "t1" }))).toStrictEqual({
      _tag: "team",
      teamId: "t1",
    });
    expect(favouriteTargetOf(row("b", "a0", { personId: "m1" }))).toStrictEqual({
      _tag: "person",
      personId: "m1",
    });
    expect(favouriteTargetOf(row("c", "a0", { memberAgentConversationId: "c1" }))).toStrictEqual({
      _tag: "conversation",
      conversationId: "c1",
    });
    expect(favouriteTargetOf(row("d", "a0"))).toBeNull();
  });
});

describe("reorderIndexes", () => {
  it("reports where a row came from and where it lands", () => {
    const upIntent = moveIntent({ rows, id: "third", direction: "up" });
    const downIntent = moveIntent({ rows, id: "first", direction: "down" });

    expect(upIntent && reorderIndexes(rows, upIntent)).toStrictEqual({ fromIndex: 2, toIndex: 1 });
    expect(downIntent && reorderIndexes(rows, downIntent)).toStrictEqual({
      fromIndex: 0,
      toIndex: 1,
    });
    expect(
      reorderIndexes(rows, { id: "third", position: "a", beforeId: null, afterId: "first" }),
    ).toStrictEqual({ fromIndex: 2, toIndex: 0 });
  });
});
