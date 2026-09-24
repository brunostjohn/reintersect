import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatLocalTime, isViewerTimeZone } from "./localTime";

const DATE = new Date("2026-09-17T12:00:00Z");

const formatted = (timeZone: string, locale?: string) =>
  Option.getOrThrow(formatLocalTime({ date: DATE, timeZone, locale })).replace(/\s/g, " ");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("formatLocalTime", () => {
  it("reads the instant on the same twelve hour clock as the rest of the app", () => {
    expect(formatted("America/Los_Angeles")).toBe("5:00 AM");
  });

  it("reads the same instant on the twenty four hour clock a twenty four hour locale asks for", () => {
    expect(formatted("Europe/Berlin", "de-DE")).toBe("14:00");
  });

  it("returns none for a zone the platform rejects", () => {
    const rejected = formatLocalTime({ date: DATE, timeZone: "Mars/Olympus_Mons" });

    expect(Option.isNone(rejected)).toBe(true);
  });

  it("keeps one formatter per zone and locale and reuses it", () => {
    const warmed = formatLocalTime({ date: DATE, timeZone: "Europe/Lisbon" });

    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => {
      throw new Error("a cached formatter must not be built again");
    });

    const reused = formatLocalTime({ date: DATE, timeZone: "Europe/Lisbon" });
    const otherLocale = formatLocalTime({ date: DATE, timeZone: "Europe/Lisbon", locale: "de-DE" });
    const otherZone = formatLocalTime({ date: DATE, timeZone: "Europe/Madrid" });

    expect(Option.getOrThrow(reused)).toBe(Option.getOrThrow(warmed));
    expect(Option.isNone(otherLocale)).toBe(true);
    expect(Option.isNone(otherZone)).toBe(true);
  });
});

describe("isViewerTimeZone", () => {
  it("recognises the zone the viewer's runtime resolves to", () => {
    const viewerTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    const elsewhere = viewerTimeZone === "Pacific/Chatham" ? "Asia/Kolkata" : "Pacific/Chatham";

    expect(isViewerTimeZone(viewerTimeZone)).toBe(true);
    expect(isViewerTimeZone(elsewhere)).toBe(false);
  });
});
