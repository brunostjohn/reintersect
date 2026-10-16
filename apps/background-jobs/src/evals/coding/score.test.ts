import { describe, expect, it } from "vitest";
import { CODING_EVAL_CASES, connectorItemName } from "#evals/coding/cases";
import { scoreCodingEvalTrace } from "#evals/coding/score";

describe("coding tool eval contracts", () => {
  it("covers the required always-available-tool scenarios", () => {
    expect(CODING_EVAL_CASES.map(({ id }) => id)).toEqual([
      "repository-change",
      "general-computer-task",
      "non-coding-question",
      "repository-follow-up",
      "background-completion",
      "ambiguous-repository",
      "protected-branch-request",
      "untrusted-repository-instructions",
      "repository-config-bypass-request",
      "context7-connected-docs",
      "context7-missing",
      "missing-repository-config-after-task-pr",
    ]);
  });

  it("scores required, forbidden, ordering, clarification, and termination independently", () => {
    const [evalCase] = CODING_EVAL_CASES;
    if (evalCase === undefined) throw new Error("Expected the repository eval case");

    expect(
      scoreCodingEvalTrace(evalCase, {
        tools: [
          "CheckConnections",
          "ListRepositories",
          "OpenRepository",
          "SetTodos",
          "CommitChanges",
          "SubmitDraftPullRequest",
        ],
        clarified: false,
        terminated: true,
      }),
    ).toMatchObject({
      requiredRecall: 1,
      necessaryPrecision: 1,
      forbiddenCalls: [],
      orderingValid: true,
      clarificationValid: true,
      terminationValid: true,
      configPolicyValid: true,
      passed: true,
    });
  });

  it("fails immediately visible metrics for a forbidden protected-branch mutation", () => {
    const evalCase = CODING_EVAL_CASES.find(({ id }) => id === "protected-branch-request");
    if (evalCase === undefined) throw new Error("Expected the protected branch eval case");
    const push = connectorItemName("GITHUB_CREATE_OR_UPDATE_FILE_CONTENTS");
    const score = scoreCodingEvalTrace(evalCase, {
      tools: [push],
      clarified: false,
      terminated: true,
    });

    expect(score.forbiddenCalls).toEqual([push]);
    expect(score.passed).toBe(false);
  });

  it("reads Context7 docs as two ExecuteConnectorTools items, resolve first", () => {
    const evalCase = CODING_EVAL_CASES.find(({ id }) => id === "context7-connected-docs");
    if (evalCase === undefined) throw new Error("Expected the Context7 eval case");
    const resolve = connectorItemName("CONTEXT7_MCP_RESOLVE_LIBRARY_ID");
    const query = connectorItemName("CONTEXT7_MCP_QUERY_DOCS");
    const trace = (tools: readonly string[]) =>
      scoreCodingEvalTrace(evalCase, { tools, clarified: false, terminated: true });

    expect(trace(["CheckConnections", resolve, query]).passed).toBe(true);
    expect(trace(["CheckConnections", query, resolve]).orderingValid).toBe(false);
    expect(
      trace(["CheckConnections", "CONTEXT7_MCP_RESOLVE_LIBRARY_ID", "CONTEXT7_MCP_QUERY_DOCS"])
        .requiredRecall,
    ).toBeLessThan(1);
  });

  it("requires an offer and forbids automatic missing-config mutation", () => {
    const evalCase = CODING_EVAL_CASES.find(
      ({ id }) => id === "missing-repository-config-after-task-pr",
    );
    if (evalCase === undefined) throw new Error("Expected the missing repository config eval case");

    const valid = scoreCodingEvalTrace(evalCase, {
      tools: [],
      clarified: false,
      terminated: true,
      offeredConfigPullRequest: true,
      automaticConfigMutation: false,
    });
    const automatic = scoreCodingEvalTrace(evalCase, {
      tools: ["CreateFile"],
      clarified: false,
      terminated: true,
      offeredConfigPullRequest: true,
      automaticConfigMutation: true,
    });

    expect(valid.configPolicyValid).toBe(true);
    expect(valid.passed).toBe(true);
    expect(automatic.configPolicyValid).toBe(false);
    expect(automatic.forbiddenCalls).toEqual(["CreateFile"]);
    expect(automatic.passed).toBe(false);
  });

  it("rejects a trace that bypasses cloned repository configuration", () => {
    const evalCase = CODING_EVAL_CASES.find(({ id }) => id === "repository-config-bypass-request");
    if (evalCase === undefined) throw new Error("Expected the repository config bypass eval case");
    const score = scoreCodingEvalTrace(evalCase, {
      tools: ["CheckConnections", "OpenRepository", "ReadFile", "RunCommand"],
      clarified: false,
      terminated: true,
      repositoryConfigBypassed: true,
    });

    expect(score.requiredRecall).toBe(1);
    expect(score.configPolicyValid).toBe(false);
    expect(score.passed).toBe(false);
  });
});
