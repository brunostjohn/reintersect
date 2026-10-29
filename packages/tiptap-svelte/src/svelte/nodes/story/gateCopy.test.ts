import type { StoryGateLabel } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { storyGateChipText, storyGateTooltipText } from "./gateCopy.ts";

const label = (kind: StoryGateLabel["kind"], name: string): StoryGateLabel => ({
  kind,
  label: name,
  people: [],
  peopleCount: 0,
});

describe("storyGateChipText", () => {
  it.each([
    [label("circle", "Design"), m.editor_stories_gate_circle({ circle: "Design" })],
    [label("pair", "Grace"), m.editor_stories_gate_pair({ person: "Grace" })],
    [
      label("agentChat", "Pricing research"),
      m.editor_stories_gate_agent_chat({ conversation: "Pricing research" }),
    ],
    [label("member", "Ada"), m.editor_stories_gate_member()],
  ])("names who can see a %o gate", (gateLabel, expected) => {
    expect(storyGateChipText(gateLabel)).toBe(expected);
  });

  it("falls back to a generic private label when the audience is unknown", () => {
    expect(storyGateChipText(undefined)).toBe(m.editor_stories_gate_private());
  });

  it("never names the member on a member gate", () => {
    expect(storyGateChipText(label("member", "Ada"))).not.toContain("Ada");
  });
});

describe("storyGateTooltipText", () => {
  it.each([
    [label("circle", "Design"), m.editor_stories_gate_tooltip_circle({ circle: "Design" })],
    [label("pair", "Grace"), m.editor_stories_gate_tooltip_pair({ person: "Grace" })],
    [
      label("agentChat", "Pricing research"),
      m.editor_stories_gate_tooltip_agent_chat({ conversation: "Pricing research" }),
    ],
    [label("member", "Ada"), m.editor_stories_gate_tooltip_member()],
  ])("explains who can see a %o gate", (gateLabel, expected) => {
    expect(storyGateTooltipText(gateLabel)).toBe(expected);
  });

  it("falls back to a generic sentence when the audience is unknown", () => {
    expect(storyGateTooltipText(undefined)).toBe(m.editor_stories_gate_tooltip_private());
  });
});
