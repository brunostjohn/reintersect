import { describe, expect, it } from "vitest";
import { embedStartHeight, rememberEmbedHeight } from "./embedHeights";

const X_POST = { _tag: "x", statusId: "20" } as const;

const INSTAGRAM_POST = { _tag: "instagram", kind: "post", code: "BsOGulcndj-" } as const;

describe("embedStartHeight", () => {
  it("estimates a post that has never been measured", () => {
    expect(embedStartHeight(X_POST, "https://x.com/jack/status/20")).toBe(420);
    expect(embedStartHeight(INSTAGRAM_POST, "https://www.instagram.com/p/unmeasured/")).toBe(640);
  });

  it("starts at the height measured earlier in the session", () => {
    const url = "https://x.com/jack/status/21";

    rememberEmbedHeight(url, 612);

    expect(embedStartHeight(X_POST, url)).toBe(612);
    expect(embedStartHeight(X_POST, "https://x.com/jack/status/22")).toBe(420);
  });

  it("keeps the latest measure for a URL", () => {
    const url = "https://www.instagram.com/p/remeasured/";

    rememberEmbedHeight(url, 700);
    rememberEmbedHeight(url, 812);

    expect(embedStartHeight(INSTAGRAM_POST, url)).toBe(812);
  });
});
