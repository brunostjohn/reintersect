import { describe, expect, it } from "vitest";
import { recapOpenUrl } from "./recapOpen";

describe("recapOpenUrl", () => {
  it("points at the recap's open beacon on the backend", () => {
    expect(recapOpenUrl({ backendUrl: "https://api.reintersect.com/", token: "rcp 4k2m" })).toBe(
      "https://api.reintersect.com/call-recap/rcp%204k2m/open",
    );
  });
});
