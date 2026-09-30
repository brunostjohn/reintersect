import { describe, expect, it } from "vitest";
import { personCardHasContent, personCardTimeZone } from "./peopleCard";

describe("personCardTimeZone", () => {
  it("keeps a zone that differs from the viewer's", () => {
    expect(personCardTimeZone({ timeZone: "Asia/Tokyo", viewerTimeZone: "Europe/Dublin" })).toBe(
      "Asia/Tokyo",
    );
  });

  it("drops the viewer's own zone, a missing zone and one Intl can't read", () => {
    expect(
      personCardTimeZone({ timeZone: "Europe/Dublin", viewerTimeZone: "Europe/Dublin" }),
    ).toBeNull();
    expect(personCardTimeZone({ timeZone: null, viewerTimeZone: "Europe/Dublin" })).toBeNull();
    expect(
      personCardTimeZone({ timeZone: "Mars/Olympus_Mons", viewerTimeZone: "Europe/Dublin" }),
    ).toBeNull();
  });
});

describe("personCardHasContent", () => {
  it("opens only with facts or a local time", () => {
    expect(personCardHasContent({ factCount: 0, timeZone: null })).toBe(false);
    expect(personCardHasContent({ factCount: 2, timeZone: null })).toBe(true);
    expect(personCardHasContent({ factCount: 0, timeZone: "Asia/Tokyo" })).toBe(true);
  });
});
