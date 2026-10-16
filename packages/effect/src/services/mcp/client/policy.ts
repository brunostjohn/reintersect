import type { McpSnapshotTool, McpToolAnnotations, McpToolApproval } from "./schemas";
import type { McpClientConnector, McpToolPolicy } from "./types";
import { Array, Match } from "effect";
import { accessOf, approvalAllowedFor, reconsentReasonsOf } from "./snapshot";

export { McpToolSnapshotSchema } from "./schemas";

interface McpToolApprovalOptions {
  readonly annotations: McpToolAnnotations;
  readonly approval: McpToolApproval;
}

export const requiresApprovalOf = ({ annotations, approval }: McpToolApprovalOptions) => {
  const access = accessOf(annotations);

  return Match.value(approval).pipe(
    Match.when("always", () => true),
    Match.when("never", () => access.destructive),
    Match.when("default", () => !access.readOnly || annotations.openWorldHint !== false),
    Match.exhaustive,
  );
};

interface McpToolApprovalChoice {
  readonly annotations: McpToolAnnotations;
  readonly requiresApproval: boolean;
}

export const approvalForChoice = ({ annotations, requiresApproval }: McpToolApprovalChoice) => {
  if (requiresApproval === requiresApprovalOf({ annotations, approval: "default" })) {
    return "default";
  }

  return approvalAllowedFor(annotations, requiresApproval ? "always" : "never");
};

export const toolPolicyOf = (
  connector: Pick<McpClientConnector, "allowlist">,
  tool: McpSnapshotTool,
): McpToolPolicy => {
  const access = accessOf(tool.annotations);
  const approval = approvalAllowedFor(tool.annotations, tool.approval);

  return {
    tool,
    readOnly: access.readOnly,
    destructive: access.destructive,
    idempotent: tool.annotations.idempotentHint === true,
    openWorld: tool.annotations.openWorldHint !== false,
    allowed: Array.contains(connector.allowlist, tool.name),
    approval,
    reconsent: reconsentReasonsOf(tool),
    requiresApproval: requiresApprovalOf({ annotations: tool.annotations, approval }),
  };
};

export const usableToolPolicies = (connector: McpClientConnector) =>
  connector.status === "Disabled"
    ? []
    : Array.filter(
        Array.map(connector.tools, (tool) => toolPolicyOf(connector, tool)),
        (policy) => policy.allowed && policy.reconsent.length === 0,
      );
