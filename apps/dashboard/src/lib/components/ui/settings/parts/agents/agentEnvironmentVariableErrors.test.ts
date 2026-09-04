import { describe, expect, it } from "vitest";
import {
  AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE,
  AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
  agentEnvironmentVariableFailure,
} from "./agentEnvironmentVariableErrors";

const envelope = (failure: { readonly _tag: string; readonly key?: string }) => ({
  _tag: "EffectQueryFailure",
  failure,
});

describe("agentEnvironmentVariableFailure", () => {
  it("names the key a duplicate collides with", () => {
    expect(
      agentEnvironmentVariableFailure(
        envelope({ _tag: "AgentEnvironmentVariableDuplicateError", key: "DEPLOY_TOKEN" }),
        AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
      ),
    ).toEqual({ kind: "duplicate", line: "A variable named DEPLOY_TOKEN already exists." });
  });

  it("reports the workspace variable limit", () => {
    expect(
      agentEnvironmentVariableFailure(
        envelope({ _tag: "AgentEnvironmentVariableLimitError" }),
        AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
      ),
    ).toEqual({ kind: "limit", line: "This workspace is at its variable limit." });
  });

  it("reports a variable that is already gone", () => {
    expect(
      agentEnvironmentVariableFailure(
        envelope({ _tag: "AgentEnvironmentVariableNotFoundError" }),
        AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE,
      ),
    ).toEqual({ kind: "notFound", line: "That variable was already removed." });
  });

  it("falls back for an unmapped failure tag", () => {
    expect(
      agentEnvironmentVariableFailure(
        envelope({ _tag: "AgentEnvironmentVariableStoreError" }),
        AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
      ),
    ).toEqual({ kind: "unknown", line: AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE });
  });

  it("falls back for a defect", () => {
    expect(
      agentEnvironmentVariableFailure(
        { _tag: "EffectQueryDefect" },
        AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE,
      ),
    ).toEqual({ kind: "unknown", line: AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE });
  });

  it("falls back for a null error", () => {
    expect(
      agentEnvironmentVariableFailure(null, AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE),
    ).toEqual({ kind: "unknown", line: AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE });
  });
});
