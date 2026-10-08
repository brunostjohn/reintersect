/// <reference types="jest" />

import { localDateKey, startOfLocalDay } from "./localDate";

describe("localDateKey", () => {
  it("formats the local calendar day with zero padding", () => {
    expect(localDateKey(new Date(2026, 8, 2, 13, 45).getTime())).toBe("2026-09-02");
    expect(localDateKey(new Date(2026, 0, 5, 0, 0, 1).getTime())).toBe("2026-01-05");
  });

  it("keeps late-evening instants on their own local day", () => {
    expect(localDateKey(new Date(2026, 11, 31, 23, 59, 59).getTime())).toBe("2026-12-31");
  });
});

describe("startOfLocalDay", () => {
  it("returns local midnight for the instant's day", () => {
    const noon = new Date(2026, 8, 2, 12, 30).getTime();

    expect(startOfLocalDay(noon)).toBe(new Date(2026, 8, 2).getTime());
    expect(localDateKey(startOfLocalDay(noon))).toBe("2026-09-02");
  });

  it("is idempotent", () => {
    const midnight = startOfLocalDay(new Date(2026, 8, 2, 8).getTime());

    expect(startOfLocalDay(midnight)).toBe(midnight);
  });
});
