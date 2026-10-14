import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { similarCircle } from "./similarCircle";

const CIRCLES = [
  { name: "Design review", slug: "design-review" },
  { name: "Launch", slug: "launch" },
  { name: "Customer research", slug: "customer-research" },
];

describe("similarCircle", () => {
  it("finds a circle by its name or slug", () => {
    expect(Option.map(similarCircle(CIRCLES, "design review"), ({ slug }) => slug)).toEqual(
      Option.some("design-review"),
    );
    expect(Option.map(similarCircle(CIRCLES, "customer-research"), ({ slug }) => slug)).toEqual(
      Option.some("customer-research"),
    );
  });

  it("tolerates a typo", () => {
    expect(Option.map(similarCircle(CIRCLES, "Custmer research"), ({ slug }) => slug)).toEqual(
      Option.some("customer-research"),
    );
  });

  it("stays quiet for short or unrelated names", () => {
    expect(similarCircle(CIRCLES, "la")).toEqual(Option.none());
    expect(similarCircle(CIRCLES, "Hiring")).toEqual(Option.none());
  });
});
