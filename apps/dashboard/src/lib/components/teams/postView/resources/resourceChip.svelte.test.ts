import type { ResourceChipState } from "./resourceChip";
import { describe, expect, it } from "vitest";
import { RESOURCE_CHIPS, resourceChipDetail } from "./resourceChip";

const STATES = Object.keys(RESOURCE_CHIPS) as readonly ResourceChipState[];

describe("resourceChip", () => {
  it("draws every state of one kind with the same icon and the same tone", () => {
    const drifts = STATES.some((state) =>
      STATES.some(
        (other) =>
          RESOURCE_CHIPS[state].kind === RESOURCE_CHIPS[other].kind &&
          (RESOURCE_CHIPS[state].icon !== RESOURCE_CHIPS[other].icon ||
            RESOURCE_CHIPS[state].tone !== RESOURCE_CHIPS[other].tone),
      ),
    );

    expect(drifts).toBe(false);
  });

  it("never lends one kind's icon or tone to another kind", () => {
    const collides = STATES.some((state) =>
      STATES.some(
        (other) =>
          RESOURCE_CHIPS[state].kind !== RESOURCE_CHIPS[other].kind &&
          (RESOURCE_CHIPS[state].icon === RESOURCE_CHIPS[other].icon ||
            RESOURCE_CHIPS[state].tone === RESOURCE_CHIPS[other].tone),
      ),
    );

    expect(collides).toBe(false);
  });

  it("leaves the direction to the label, in one or two words", () => {
    const labels = STATES.map((state) => RESOURCE_CHIPS[state].label);

    expect(labels.every((label) => label.split(" ").length <= 2)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("explains every state in a full sentence", () => {
    expect(STATES.every((state) => RESOURCE_CHIPS[state].detail.endsWith("."))).toBe(true);
  });

  it("adds the stored reason to the explanation", () => {
    expect(resourceChipDetail("related", "Shares 2 memories")).toBe(
      `${RESOURCE_CHIPS.related.detail} Shares 2 memories`,
    );
    expect(resourceChipDetail("mentions", null)).toBe(RESOURCE_CHIPS.mentions.detail);
  });
});
