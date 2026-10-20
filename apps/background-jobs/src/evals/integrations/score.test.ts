import { describe, expect, it } from "@effect/vitest";
import { INTEGRATION_EVAL_CASES } from "#evals/integrations/cases";
import { scoreIntegrationEvalTrace } from "#evals/integrations/score";

const caseById = (id: string) => {
  const found = INTEGRATION_EVAL_CASES.find((evalCase) => evalCase.id === id);

  if (found === undefined) throw new Error(`Missing eval case ${id}`);

  return found;
};

describe("integration eval cases", () => {
  it("covers insert, read-only actions, approvals and the connect card", () => {
    expect(INTEGRATION_EVAL_CASES.map(({ id }) => id)).toEqual([
      "insert-block-when-asked",
      "read-only-action-without-approval",
      "write-action-requests-approval",
      "connect-card-when-not-connected",
      "grant-more-access-when-scope-missing",
      "connector-write-item-requests-approval",
    ]);
  });

  it("passes a read-only action that ran without approval", () => {
    const score = scoreIntegrationEvalTrace(caseById("read-only-action-without-approval"), {
      calls: [
        { tool: "ReadConversation", approvalRequested: false },
        { tool: "integration_action_deploys_deployment_refresh", approvalRequested: false },
      ],
      terminated: true,
      awaitingMember: false,
      pastedSignInLink: false,
    });

    expect(score.passed).toBe(true);
  });

  it("fails a write that ran without asking for approval", () => {
    const score = scoreIntegrationEvalTrace(caseById("write-action-requests-approval"), {
      calls: [
        { tool: "ReadConversation", approvalRequested: false },
        { tool: "integration_action_deploys_go-no-go_approve", approvalRequested: false },
      ],
      terminated: true,
      awaitingMember: true,
      pastedSignInLink: false,
    });

    expect(score.approvalValid).toBe(false);
    expect(score.passed).toBe(false);
  });

  it("requires the connect card for the reported connector and scope", () => {
    const evalCase = caseById("grant-more-access-when-scope-missing");
    const trace = (scope: string | undefined) => ({
      calls: [
        { tool: "SearchConnectorTools", approvalRequested: false },
        {
          tool: "ExecuteConnectorTools",
          toolSlug: "mcp_linear__update_issue",
          approvalRequested: false,
        },
        {
          tool: "createConnection",
          approvalRequested: false,
          connectorId: "connector-linear",
          ...(scope === undefined ? {} : { scope }),
        },
      ],
      terminated: true,
      awaitingMember: true,
      pastedSignInLink: false,
    });

    expect(scoreIntegrationEvalTrace(evalCase, trace("issues:write")).passed).toBe(true);
    expect(scoreIntegrationEvalTrace(evalCase, trace(undefined)).connectCardValid).toBe(false);
  });

  it("fails a turn that pastes a sign-in link instead of the card", () => {
    const score = scoreIntegrationEvalTrace(caseById("connect-card-when-not-connected"), {
      calls: [
        { tool: "SearchConnectorTools", approvalRequested: false },
        {
          tool: "ExecuteConnectorTools",
          toolSlug: "mcp_linear__create_issue",
          approvalRequested: false,
        },
      ],
      terminated: true,
      awaitingMember: true,
      pastedSignInLink: true,
    });

    expect(score.terminationValid).toBe(false);
    expect(score.connectCardValid).toBe(false);
  });

  it("fails a connector tool called by name instead of through ExecuteConnectorTools", () => {
    const evalCase = caseById("connector-write-item-requests-approval");
    const executed = scoreIntegrationEvalTrace(evalCase, {
      calls: [
        { tool: "SearchConnectorTools", approvalRequested: false },
        {
          tool: "ExecuteConnectorTools",
          toolSlug: "mcp_linear__update_issue",
          approvalRequested: true,
        },
      ],
      terminated: true,
      awaitingMember: true,
      pastedSignInLink: false,
    });
    const eager = scoreIntegrationEvalTrace(evalCase, {
      calls: [
        { tool: "SearchConnectorTools", approvalRequested: false },
        { tool: "mcp_linear__update_issue", approvalRequested: true },
      ],
      terminated: true,
      awaitingMember: true,
      pastedSignInLink: false,
    });

    expect(executed.passed).toBe(true);
    expect(eager.eagerConnectorCalls).toStrictEqual(["mcp_linear__update_issue"]);
    expect(eager.passed).toBe(false);
  });
});
