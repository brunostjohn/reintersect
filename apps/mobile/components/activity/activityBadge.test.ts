/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { formatActivityBadge } from "./activityBadge";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activity"),
);

describe("formatActivityBadge", () => {
  it("hides zero, counts to nine, then caps like the web sidebar", () => {
    expect(formatActivityBadge(0)).toBeUndefined();
    expect(formatActivityBadge(1)).toBe("1");
    expect(formatActivityBadge(9)).toBe("9");
    expect(formatActivityBadge(10)).toBe("9+");
    expect(formatActivityBadge(100)).toBe("9+");
  });
});
