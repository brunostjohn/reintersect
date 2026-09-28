import { describe, expect, it } from "vitest";
import { channelLabel } from "./format";

describe("channelLabel", () => {
  it("prefixes a single hash", () => {
    expect(channelLabel("general")).toBe("#general");
    expect(channelLabel("#eng")).toBe("#eng");
  });
});
