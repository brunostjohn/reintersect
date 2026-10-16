import type { FormatBlockNumberOptions } from "./number.ts";
import { describe, expect, it } from "vitest";
import { blockLocale, formatBlockDuration, formatBlockNumber } from "./number.ts";

const stable = (options: Omit<FormatBlockNumberOptions, "hydrated">) =>
  formatBlockNumber({ ...options, hydrated: false });

const duration = (ms: number) => formatBlockDuration({ ms, hydrated: false }).text;

describe("blockLocale", () => {
  it("is stable before hydration and the viewer's locale after", () => {
    expect(blockLocale(false)).toBe("en-US");
    expect(blockLocale(true)).toBeUndefined();
  });
});

describe("formatBlockNumber", () => {
  it("groups plain numbers, spaces word units and keeps symbol units tight", () => {
    expect(stable({ value: 18_402, unit: "jobs" })).toStrictEqual({
      text: "18,402\u00A0jobs",
      exact: "18,402\u00A0jobs",
      compact: false,
    });
    expect(stable({ value: 1.234_56 }).text).toBe("1.23");
    expect(stable({ value: 21.5, unit: "°C" }).text).toBe("21.5°C");
  });

  it("compacts large values by density and keeps the exact value", () => {
    expect(stable({ value: 2_500_000 })).toStrictEqual({
      text: "2.5M",
      exact: "2,500,000",
      compact: true,
    });
    expect(stable({ value: 18_400 }).text).toBe("18,400");
    expect(stable({ value: 18_400, density: "axis" }).text).toBe("18.4K");
  });

  it("compacts 1e300 at full density and keeps the exact value scientific", () => {
    expect(stable({ value: 1.234_567e300 })).toStrictEqual({
      text: "1.23E300",
      exact: "1.23457E300",
      compact: true,
    });
  });

  it("floors tiny values and signs them", () => {
    expect(stable({ value: 0.004 }).text).toBe("<0.01");
    expect(stable({ value: -0.004 }).text).toBe("\u2212<0.01");
    expect(stable({ value: 0.004, signed: true }).text).toBe("+<0.01");
    expect(stable({ value: 0.004 }).exact).toBe("0.004");
  });

  it("formats currency without cents for whole amounts and compacts it", () => {
    expect(stable({ value: 1234.5, format: "currency", currency: "USD" }).text).toBe("$1,234.50");
    expect(stable({ value: 1200, format: "currency", currency: "USD" }).text).toBe("$1,200");
    expect(
      stable({ value: 18_400, format: "currency", currency: "USD", density: "axis" }).text,
    ).toBe("$18.4K");
    expect(stable({ value: 1_200_000, format: "currency", currency: "USD" }).text).toBe("$1.2M");
  });

  it("scales bytes to the largest 1000-based unit at or above one", () => {
    expect(stable({ value: 512, format: "bytes" })).toStrictEqual({
      text: "512 B",
      exact: "512 bytes",
      compact: false,
    });
    expect(stable({ value: 512.7, format: "bytes" }).text).toBe("513 B");
    expect(stable({ value: 2000, format: "bytes" }).text).toBe("2 kB");
    expect(stable({ value: 18_400_000, format: "bytes" })).toStrictEqual({
      text: "18.4 MB",
      exact: "18,400,000 bytes",
      compact: true,
    });
    expect(stable({ value: 1_234_567_890, format: "bytes" }).text).toBe("1.2 GB");
    expect(stable({ value: 1, format: "bytes" }).exact).toBe("1 byte");
  });

  it("reads percents as fractions with a decimal only below ten percent", () => {
    expect(stable({ value: 0.085, format: "percent" }).text).toBe("8.5%");
    expect(stable({ value: 0.456, format: "percent" }).text).toBe("46%");
    expect(stable({ value: 0.456, format: "percent" }).exact).toBe("45.6%");
    expect(stable({ value: 1_000_000, format: "percent" }).compact).toBe(false);
  });

  it("signs with a true minus and a plus, and leaves zero unsigned", () => {
    expect(stable({ value: 0.08, format: "percent", signed: true }).text).toBe("+8%");
    expect(stable({ value: -1200, format: "currency", currency: "USD", signed: true }).text).toBe(
      "\u2212$1,200",
    );
    expect(stable({ value: -5 }).text).toBe("\u22125");
    expect(stable({ value: 0, signed: true }).text).toBe("0");
  });

  it("formats durations through the duration formatter", () => {
    expect(stable({ value: 3_661_000, format: "duration" }).text).toBe("1h 1m");
    expect(stable({ value: -90_000, format: "duration", signed: true }).text).toBe("\u22121m 30s");
  });
});

describe("formatBlockDuration", () => {
  it("shows zero and sub-second values directly", () => {
    expect(duration(0)).toBe("0s");
    expect(duration(450)).toBe("450ms");
  });

  it("keeps the two largest adjacent units and carries the rounding", () => {
    expect(duration(3_661_000)).toBe("1h 1m");
    expect(duration((3 * 24 + 4) * 3_600_000)).toBe("3d 4h");
    expect(duration(86_399_000)).toBe("1d");
    expect(duration(59_500)).toBe("1m");
    expect(duration(1500)).toBe("2s");
  });

  it("switches to years and days past a year", () => {
    expect(duration((10 * 365 + 6) * 86_400_000)).toBe("10y 6d");
  });

  it("keeps every unit in the exact value", () => {
    expect(formatBlockDuration({ ms: 3_661_250, hydrated: false })).toStrictEqual({
      text: "1h 1m",
      exact: "1h 1m 1s 250ms",
      compact: true,
    });
  });

  it("falls back to English unit letters where the runtime has no unit formatting", () => {
    const { NumberFormat } = Intl;

    try {
      Object.defineProperty(Intl, "NumberFormat", {
        configurable: true,
        value: class UnitlessNumberFormat extends NumberFormat {
          constructor(locale?: string, options?: Intl.NumberFormatOptions) {
            if (options?.style === "unit") throw new RangeError("unit style is unsupported");

            super(locale, options);
          }
        },
      });

      expect(duration(3_661_000)).toBe("1h 1m");
      expect(duration(450)).toBe("450ms");
    } finally {
      Object.defineProperty(Intl, "NumberFormat", { configurable: true, value: NumberFormat });
    }
  });
});
