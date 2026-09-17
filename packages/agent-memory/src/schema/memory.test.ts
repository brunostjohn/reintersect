import { describe, expect, it } from "vitest";
import { MEMORY_TEXT_MAX_CHARS, memoryStatus } from "./memory";

const SUPERSEDED_AT = new Date("2026-09-10T10:00:00.000Z");
const FORGOTTEN_AT = new Date("2026-09-12T10:00:00.000Z");

describe("memoryStatus", () => {
  it("reports a live row as current", () => {
    expect(memoryStatus({ supersededAt: null, forgottenAt: null })).toBe("current");
  });

  it("reports a replaced row as superseded", () => {
    expect(memoryStatus({ supersededAt: SUPERSEDED_AT, forgottenAt: null })).toBe("superseded");
  });

  it("reports a tombstoned row as forgotten", () => {
    expect(memoryStatus({ supersededAt: null, forgottenAt: FORGOTTEN_AT })).toBe("forgotten");
  });

  it("lets forgetting win over supersession", () => {
    expect(memoryStatus({ supersededAt: SUPERSEDED_AT, forgottenAt: FORGOTTEN_AT })).toBe(
      "forgotten",
    );
  });
});

describe("MEMORY_TEXT_MAX_CHARS", () => {
  it("matches the persisted wire limit", () => {
    expect(MEMORY_TEXT_MAX_CHARS).toBe(700);
  });
});
