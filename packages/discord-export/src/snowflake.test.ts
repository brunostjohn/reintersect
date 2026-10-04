import { describe, expect, it } from "@effect/vitest";
import { DISCORD_EPOCH_MS, msToSnowflake, snowflakeToMs } from "./snowflake.ts";

describe("snowflakes", () => {
  it("reads the documented example snowflake", () => {
    expect(new Date(snowflakeToMs("175928847299117063")).toISOString()).toBe(
      "2016-04-30T11:18:25.796Z",
    );
  });

  it.each([
    DISCORD_EPOCH_MS + 1,
    Date.parse("2021-04-20T16:20:00.000Z"),
    Date.parse("2026-10-03T11:00:00.123Z"),
  ])("round trips %s through a snowflake", (ms) => {
    expect(snowflakeToMs(msToSnowflake(ms))).toBe(ms);
  });

  it("bounds a time at or before the Discord epoch to zero", () => {
    expect(msToSnowflake(DISCORD_EPOCH_MS)).toBe("0");
    expect(msToSnowflake(0)).toBe("0");
  });

  it("orders snowflakes the same way as their times", () => {
    const earlier = BigInt(msToSnowflake(Date.parse("2025-01-01T00:00:00Z")));
    const later = BigInt(msToSnowflake(Date.parse("2025-01-01T00:00:01Z")));

    expect(earlier < later).toBe(true);
  });
});
