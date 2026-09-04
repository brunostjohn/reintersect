import { describe, expect, it } from "vitest";
import {
  AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT,
  formatAgentEnvironmentVariableDate,
  validateAgentEnvironmentVariable,
} from "./environmentVariables";

const valid = {
  existingKeys: [] as string[],
  key: "DEPLOY_TOKEN",
  value: "secret",
  valueRequired: true,
};

describe("agent environment variable validation", () => {
  it.each(["1TOKEN", "BAD-NAME", "WITH SPACE", ""])('rejects invalid key "%s"', (key) => {
    expect(validateAgentEnvironmentVariable({ ...valid, key })).not.toBeNull();
  });

  it("rejects duplicate keys in one scope", () => {
    expect(validateAgentEnvironmentVariable({ ...valid, existingKeys: ["DEPLOY_TOKEN"] })).toBe(
      "A variable with this name already exists.",
    );
  });

  it("allows an edit to keep its current key and omit a replacement value", () => {
    expect(
      validateAgentEnvironmentVariable({
        ...valid,
        existingKeys: ["DEPLOY_TOKEN"],
        originalKey: "DEPLOY_TOKEN",
        value: "",
        valueRequired: false,
      }),
    ).toBeNull();
  });

  it("rejects oversized values", () => {
    expect(
      validateAgentEnvironmentVariable({
        ...valid,
        value: "x".repeat(AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT + 1),
      }),
    ).toBe("Values must be 32 KB or smaller.");
  });

  it("formats update dates without exposing values", () => {
    expect(formatAgentEnvironmentVariableDate("2026-08-28T12:00:00.000Z")).toBe("28 Aug 2026");
  });
});
