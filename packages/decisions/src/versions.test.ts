import { describe, expect, it } from "vitest";
import {
  COMPOSITION_PROMPT_VERSION,
  DECISION_GATHER_VERSION,
  DECISION_PIPELINE_VERSION,
  EXTRACTION_PROMPT_VERSION,
} from "./versions";

describe("decision pipeline version", () => {
  it("changes when any persisted stage contract changes", () => {
    expect(DECISION_PIPELINE_VERSION).toBe(
      `${DECISION_GATHER_VERSION}:${EXTRACTION_PROMPT_VERSION}:${COMPOSITION_PROMPT_VERSION}`,
    );
  });
});
