/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { formatNeedsYouBadge } from "./activityBadge";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activity"),
);

describe("formatNeedsYouBadge", () => {
  it("hides zero, counts to nine, then caps like the web sidebar", () => {
    expect(formatNeedsYouBadge(0)).toBeUndefined();
    expect(formatNeedsYouBadge(1)).toBe("1");
    expect(formatNeedsYouBadge(9)).toBe("9");
    expect(formatNeedsYouBadge(10)).toBe("9+");
    expect(formatNeedsYouBadge(100)).toBe("9+");
  });
});
