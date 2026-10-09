import { describe, expect, it } from "vitest";
import { publicLinkOpenBeaconUrl } from "./beacons";

describe("publicLinkOpenBeaconUrl", () => {
  it("points at the public link's open beacon on the backend", () => {
    expect(
      publicLinkOpenBeaconUrl({ backendUrl: "https://api.reintersect.com/", token: "pl 4k2m" }),
    ).toBe("https://api.reintersect.com/public-links/pl%204k2m/open");
  });
});
