import { describe, expect, it } from "vitest";
import { desktopAvatarUrl } from "./notificationAvatar";

describe("desktopAvatarUrl", () => {
  it("swaps a webp avatar variant for its jpeg rung", () => {
    expect(
      desktopAvatarUrl("https://apollo.cdn.reintersect.com/avatars/ada.png__v/w128.webp"),
    ).toBe("https://apollo.cdn.reintersect.com/avatars/ada.png__v/w128.jpeg");
  });

  it("leaves an original avatar unchanged", () => {
    const url = "https://apollo.cdn.reintersect.com/avatars/ada.webp";

    expect(desktopAvatarUrl(url)).toBe(url);
  });

  it("leaves rungs without a jpeg counterpart unchanged", () => {
    const url = "https://apollo.cdn.reintersect.com/avatars/ada.png__v/w256.webp";

    expect(desktopAvatarUrl(url)).toBe(url);
  });

  it("only rewrites a variant suffix at the end of the URL", () => {
    const url = "https://apollo.cdn.reintersect.com/avatars/ada.png__v/w128.webp/ada.png";

    expect(desktopAvatarUrl(url)).toBe(url);
  });
});
