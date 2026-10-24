import { Either, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  CircleAgentLevelSchema,
  effectiveCircleAgentLevel,
  lowerCircleAgentLevel,
} from "./circleAgentLevel";

describe("effectiveCircleAgentLevel", () => {
  it.each([
    [true, false],
    [false, true],
    [true, true],
  ])("keeps external %s and connected %s circles on mentions", (external, connected) => {
    expect(
      effectiveCircleAgentLevel({ stored: "high", visibility: "public", external, connected }),
    ).toBe("mentions");
    expect(
      effectiveCircleAgentLevel({ stored: null, visibility: "private", external, connected }),
    ).toBe("mentions");
  });

  it.each([
    ["mentions", "public"],
    ["low", "public"],
    ["high", "public"],
    ["mentions", "private"],
    ["medium", "private"],
    ["high", "private"],
  ] as const)("uses the stored %s level in a %s circle", (stored, visibility) => {
    expect(
      effectiveCircleAgentLevel({ stored, visibility, external: false, connected: false }),
    ).toBe(stored);
  });

  it("defaults a public circle to medium", () => {
    expect(
      effectiveCircleAgentLevel({
        stored: null,
        visibility: "public",
        external: false,
        connected: false,
      }),
    ).toBe("medium");
  });

  it("defaults a private circle to low", () => {
    expect(
      effectiveCircleAgentLevel({
        stored: null,
        visibility: "private",
        external: false,
        connected: false,
      }),
    ).toBe("low");
  });
});

describe("lowerCircleAgentLevel", () => {
  it.each([
    ["high", 0, "high"],
    ["high", 1, "medium"],
    ["high", 2, "low"],
    ["high", 3, "mentions"],
    ["medium", 1, "low"],
    ["medium", 2, "mentions"],
    ["low", 1, "mentions"],
  ] as const)("lowers %s by %i step(s) to %s", (level, steps, expected) => {
    expect(lowerCircleAgentLevel(level, steps)).toBe(expected);
  });

  it.each(["mentions", "low", "medium", "high"] as const)(
    "floors %s at mentions however far it is lowered",
    (level) => {
      expect(lowerCircleAgentLevel(level, 10)).toBe("mentions");
    },
  );

  it.each(["mentions", "low", "medium", "high"] as const)(
    "never raises %s for a negative step count",
    (level) => {
      expect(lowerCircleAgentLevel(level, -2)).toBe(level);
    },
  );
});

describe("CircleAgentLevelSchema", () => {
  it.each(["mentions", "low", "medium", "high"])("accepts %s", (level) => {
    expect(Either.isRight(Schema.decodeUnknownEither(CircleAgentLevelSchema)(level))).toBe(true);
  });

  it.each(["off", "Medium", "", null])("rejects %s", (level) => {
    expect(Either.isLeft(Schema.decodeUnknownEither(CircleAgentLevelSchema)(level))).toBe(true);
  });
});
