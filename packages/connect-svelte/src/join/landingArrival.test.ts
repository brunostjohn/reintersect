import { describe, expect, it } from "vitest";
import { arrivedFromJoinLanding, withoutJoinLandingArrival } from "./landingArrival";

describe("join landing arrival", () => {
  it("recognises an arrival from the share landing", () => {
    expect(
      arrivedFromJoinLanding(
        new URL("https://app.test/connect/join/invite_1/reintersect?from=landing"),
      ),
    ).toBe(true);
  });

  it.each([
    "https://app.test/connect/join/invite_1/reintersect",
    "https://app.test/connect/join/invite_1/reintersect?from=email",
  ])("ignores %s", (href) => {
    expect(arrivedFromJoinLanding(new URL(href))).toBe(false);
  });

  it("removes only the arrival marker", () => {
    const stripped = withoutJoinLandingArrival(
      new URL("https://app.test/connect/join/invite_1/reintersect?from=landing&view=all#top"),
    );

    expect(stripped.toString()).toBe(
      "https://app.test/connect/join/invite_1/reintersect?view=all#top",
    );
    expect(arrivedFromJoinLanding(stripped)).toBe(false);
  });
});
