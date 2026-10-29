import { describe, expect, it } from "vitest";
import { resultKey } from "./types";

describe("resultKey", () => {
  it("joins the kind and id with a colon", () => {
    expect(resultKey("post", "p1")).toBe("post:p1");
    expect(resultKey("decision", "post-9")).toBe("decision:post-9");
    expect(resultKey("story", "story-1")).toBe("story:story-1");
  });

  it("keeps colons inside the id", () => {
    expect(resultKey("file", "a:b")).toBe("file:a:b");
  });
});
