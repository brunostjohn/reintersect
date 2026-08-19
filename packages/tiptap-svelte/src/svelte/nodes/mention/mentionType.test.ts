import { describe, expect, it } from "vitest";
import { normalizeMentionType } from "./mentionType";

describe("normalizeMentionType", () => {
  it.each(["person", "circle", "post"] as const)("recognizes %s mentions", (type) => {
    expect(normalizeMentionType(type)).toBe(type);
  });

  it.each([undefined, null, "project", ""])("treats %s as an unknown mention", (type) => {
    expect(normalizeMentionType(type)).toBe("unknown");
  });
});
