/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { CIRCLE_STATUS_ICONS } from "@reintersect/effect/schema";
import { STATUS_ICON_LABELS, statusIconChoice } from "./statusIconLabels";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/circleChat"),
);

describe("status icon labels", () => {
  it("names every icon on the allowlist and nothing else", () => {
    expect(Object.keys(STATUS_ICON_LABELS).sort()).toEqual([...CIRCLE_STATUS_ICONS].sort());

    for (const icon of CIRCLE_STATUS_ICONS) {
      expect(STATUS_ICON_LABELS[icon]().length).toBeGreaterThan(0);
    }
  });

  it("decodes only allowlisted icon names", () => {
    expect(statusIconChoice("rocket")).toBe("rocket");
    expect(statusIconChoice("gavel")).toBeNull();
    expect(statusIconChoice("not-an-icon")).toBeNull();
    expect(statusIconChoice(null)).toBeNull();
  });
});
