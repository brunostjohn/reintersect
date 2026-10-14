import { describe, expect, it } from "vitest";
import { conversationTitle } from "./rowLabels";

describe("conversationTitle", () => {
  it("keeps a real title and names an empty one", () => {
    expect(conversationTitle("Team price")).toBe("Team price");
    expect(conversationTitle("   ")).toBe("Untitled conversation");
    expect(conversationTitle(null)).toBe("Untitled conversation");
  });
});
