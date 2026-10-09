import { describe, expect, it } from "vitest";
import { avatarSource } from "./avatar";

describe("avatarSource", () => {
  it("picks the smallest srcset candidate that covers the bucket", () => {
    const avatar = { url: "full.png", srcset: "a.webp 32w, c.webp 128w, b.webp 64w" };

    expect(avatarSource(avatar, 64)).toBe("b.webp");
    expect(avatarSource(avatar, 192)).toBe("c.webp");
    expect(avatarSource({ url: "full.png", srcset: undefined }, 64)).toBe("full.png");
  });
});
