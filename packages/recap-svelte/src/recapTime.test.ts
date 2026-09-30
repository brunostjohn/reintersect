import { describe, expect, it } from "vitest";
import { formatRecapDue, formatRecapLength, formatRecapStart } from "./recapTime";

const STARTED_AT = Date.UTC(2026, 8, 22, 15, 0);

describe("recap time formatting", () => {
  it("renders a stable UTC start time before mount", () => {
    expect(formatRecapStart(STARTED_AT, false)).toMatch(/^Tue, Sep 22, 3:00\sPM UTC$/);
  });

  it("renders the due date as a calendar day in every zone", () => {
    expect(formatRecapDue("2026-09-24", false)).toBe("Sep 24");
    expect(formatRecapDue("2026-09-24", true)).toContain("24");
  });

  it("rounds the call length to minutes", () => {
    expect(formatRecapLength(30)).toBe("Under a minute");
    expect(formatRecapLength(1452)).toBe("24 min");
  });
});
