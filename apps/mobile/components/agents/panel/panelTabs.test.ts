/// <reference types="jest" />

import type { PanelTabRow } from "./types";
import { clampTabTitle, moveIntent, planTabOpen } from "./panelTabs";

const PANEL_TAB_LIMIT = 8;

jest.mock("@reintersect/zero/mutations", () => ({
  PANEL_TAB_LIMIT: 8,
  PANEL_TAB_TITLE_MAX_LENGTH: 60,
  resolveAppendPosition: (last: string | null) => `${last ?? ""}+`,
  resolveBetweenPosition: (before: string | null, after: string | null) =>
    `${before ?? ""}|${after ?? ""}`,
}));

const tab = (id: string, position: string, overrides: Partial<PanelTabRow> = {}): PanelTabRow =>
  ({
    id,
    memberId: "member-a",
    conversationId: "conversation-a",
    kind: "subagent",
    targetId: `target-${id}`,
    path: null,
    title: id,
    position,
    createdAt: Number(id.replace(/\D/g, "") || 0),
    updatedAt: 0,
    ...overrides,
  }) as PanelTabRow;

const NO_USAGE = new Map<string, number>();

describe("panel tabs", () => {
  it("reveals an open tab for the same target instead of adding another", () => {
    const tabs = [tab("t1", "a0", { kind: "activity", targetId: null })];

    expect(planTabOpen({ tabs, kind: "activity", targetId: null, lastUsed: NO_USAGE })).toEqual({
      type: "reveal",
      id: "t1",
    });
  });

  it("appends after the last tab while there is room", () => {
    const plan = planTabOpen({
      tabs: [tab("t1", "a0")],
      kind: "subagent",
      targetId: "target-new",
      lastUsed: NO_USAGE,
    });

    expect(plan).toEqual({ type: "insert", position: "a0+" });
  });

  it("replaces the least recently used subagent when full, and refuses other kinds", () => {
    const tabs = Array.from({ length: PANEL_TAB_LIMIT }, (_, index) =>
      tab(`t${index + 1}`, `a${index}`),
    );
    const lastUsed = new Map(tabs.map(({ id }, index) => [id, index === 2 ? 0 : index + 10]));
    const plan = planTabOpen({ tabs, kind: "subagent", targetId: "target-new", lastUsed });

    expect(plan.type === "insert" && plan.replaced?.id).toBe("t3");
    expect(planTabOpen({ tabs, kind: "activity", targetId: null, lastUsed }).type).toBe("full");
  });

  it("moves a tab between its neighbours and stops at the edges", () => {
    const tabs = [tab("t1", "a0"), tab("t2", "a1"), tab("t3", "a2")];
    const left = moveIntent({ tabs, id: "t3", direction: "left" });

    expect(left).toEqual({ id: "t3", position: "a0|a1", beforeId: "t1", afterId: "t2" });
    expect(moveIntent({ tabs, id: "t1", direction: "right" })).toMatchObject({
      beforeId: "t2",
      afterId: "t3",
    });
    expect(moveIntent({ tabs, id: "t1", direction: "left" })).toBeNull();
    expect(moveIntent({ tabs, id: "t3", direction: "right" })).toBeNull();
  });

  it("clamps titles to one line within the limit", () => {
    expect(clampTabTitle("  Survey\n the   repo ", "Subagent")).toBe("Survey the repo");
    expect(clampTabTitle("   ", "Subagent")).toBe("Subagent");
    expect(clampTabTitle("x".repeat(80), "Subagent").length).toBeLessThanOrEqual(61);
  });
});
