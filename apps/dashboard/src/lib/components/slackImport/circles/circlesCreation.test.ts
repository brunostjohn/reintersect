import { describe, expect, it } from "vitest";
import { circlesCreationPhase } from "./circlesCreation";

describe("circlesCreationPhase", () => {
  it("is creating while the circles job is queued or running", () => {
    expect(circlesCreationPhase("queued")).toBe("creating");
    expect(circlesCreationPhase("running")).toBe("creating");
  });

  it("is failed once the circles job failed", () => {
    expect(circlesCreationPhase("failed")).toBe("failed");
  });

  it("is settled once created, skipped, never started or unknown", () => {
    expect(circlesCreationPhase("completed")).toBe("settled");
    expect(circlesCreationPhase("skipped")).toBe("settled");
    expect(circlesCreationPhase("idle")).toBe("settled");
    expect(circlesCreationPhase(undefined)).toBe("settled");
  });
});
