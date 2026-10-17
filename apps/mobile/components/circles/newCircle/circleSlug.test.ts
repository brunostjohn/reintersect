/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { availableCircleSlug, circleNameSlug } from "./circleSlug";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/circleSlug"),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("../../../../../packages/zero/src/helpers/circleSlugCandidates"),
);

describe("circle URLs", () => {
  it.each([
    ["My Team", "my-team"],
    ["  Café -- team!  ", "cafe-team"],
    ["🎉", "circle"],
    ["你好", "circle"],
  ])("derives %s as %s", (name, expected) => {
    expect(circleNameSlug(name)).toBe(expected);
  });

  it("uses the first available candidate supplied by this attempt", () => {
    const suffixes = ["bc", "wxyz", "random", "fresh12chars"];

    expect(availableCircleSlug({ slug: "team", suffixes, occupied: ["team"] })).toBe("team-bc");
    expect(availableCircleSlug({ slug: "team", suffixes, occupied: ["team", "team-bc"] })).toBe(
      "team-wxyz",
    );
    expect(availableCircleSlug({ slug: "team", suffixes, occupied: [] })).toBe("team");
    expect(availableCircleSlug({ slug: "all", suffixes, occupied: [] })).toBe("all-bc");
  });

  it("reports exhaustion instead of previewing an occupied URL", () => {
    const occupied = ["team", "team-bc", "team-wxyz"];

    expect(
      availableCircleSlug({ slug: "team", suffixes: ["bc", "wxyz"], occupied }),
    ).toBeUndefined();
    expect(availableCircleSlug({ slug: "team", suffixes: ["xy", "abcd"], occupied })).toBe(
      "team-xy",
    );
  });
});
