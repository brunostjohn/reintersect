import { describe, expect, it } from "vitest";
import {
  EXTRACTION_PROMPT_VERSION,
  MEMORY_PIPELINE_VERSION,
  PROFILE_PROMPT_VERSION,
} from "./versions";

const DATED_VERSION = /^\d{4}-\d{2}-\d{2}\.\d+$/u;

describe("memory pipeline version", () => {
  it("dates every prompt version it composes", () => {
    expect(EXTRACTION_PROMPT_VERSION).toMatch(DATED_VERSION);
    expect(PROFILE_PROMPT_VERSION).toMatch(DATED_VERSION);
  });

  it("changes when any persisted stage contract changes", () => {
    expect(MEMORY_PIPELINE_VERSION).toBe(`${EXTRACTION_PROMPT_VERSION}:${PROFILE_PROMPT_VERSION}`);
  });

  it("pins the atomic extraction contract", () => {
    expect(EXTRACTION_PROMPT_VERSION).toBe("2026-09-24.4");
  });

  it("pins the profile contract that carries facts about other people", () => {
    expect(PROFILE_PROMPT_VERSION).toBe("2026-09-16.1");
  });
});
