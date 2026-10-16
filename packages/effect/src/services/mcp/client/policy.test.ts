import type { McpSnapshotTool, McpToolAnnotations, McpToolApproval } from "./schemas";
import { describe, expect, it } from "vitest";
import { approvalForChoice, requiresApprovalOf, toolPolicyOf } from "./policy";

const READ_CLOSED: McpToolAnnotations = { readOnlyHint: true, openWorldHint: false };
const READ_OPEN: McpToolAnnotations = { readOnlyHint: true, openWorldHint: true };
const READ_UNHINTED: McpToolAnnotations = { readOnlyHint: true };
const WRITE: McpToolAnnotations = { readOnlyHint: false, destructiveHint: false };
const DESTRUCTIVE: McpToolAnnotations = {};

const REQUIRES_APPROVAL: ReadonlyArray<readonly [McpToolAnnotations, McpToolApproval, boolean]> = [
  [READ_CLOSED, "default", false],
  [READ_OPEN, "default", true],
  [READ_UNHINTED, "default", true],
  [READ_UNHINTED, "never", false],
  [READ_CLOSED, "always", true],
  [WRITE, "default", true],
  [WRITE, "never", false],
  [DESTRUCTIVE, "default", true],
  [DESTRUCTIVE, "never", true],
  [DESTRUCTIVE, "always", true],
];

const CHOICES: ReadonlyArray<readonly [McpToolAnnotations, boolean, McpToolApproval]> = [
  [READ_CLOSED, true, "always"],
  [READ_CLOSED, false, "default"],
  [READ_UNHINTED, true, "default"],
  [READ_UNHINTED, false, "never"],
  [WRITE, true, "default"],
  [WRITE, false, "never"],
  [DESTRUCTIVE, true, "default"],
  [DESTRUCTIVE, false, "default"],
];

const toolOf = (annotations: McpToolAnnotations, approval: McpToolApproval): McpSnapshotTool => ({
  name: "search_issues",
  inputSchema: { type: "object" },
  annotations,
  consented: { readOnly: annotations.readOnlyHint === true, destructive: false },
  approval,
});

describe("requiresApprovalOf", () => {
  it.each(REQUIRES_APPROVAL)("asks for %j under %s: %s", (annotations, approval, expected) => {
    expect(requiresApprovalOf({ annotations, approval })).toBe(expected);
    expect(toolPolicyOf({ allowlist: [] }, toolOf(annotations, approval)).requiresApproval).toBe(
      expected,
    );
  });
});

describe("approvalForChoice", () => {
  it.each(CHOICES)("stores %j asking=%s as %s", (annotations, requiresApproval, expected) => {
    expect(approvalForChoice({ annotations, requiresApproval })).toBe(expected);
  });

  it.each(CHOICES.filter(([annotations]) => annotations !== DESTRUCTIVE))(
    "keeps %j asking=%s after the server reads the stored choice",
    (annotations, requiresApproval) => {
      const approval = approvalForChoice({ annotations, requiresApproval });

      expect(requiresApprovalOf({ annotations, approval })).toBe(requiresApproval);
    },
  );
});

describe("toolPolicyOf", () => {
  it("never lets a destructive tool keep a never override", () => {
    expect(toolPolicyOf({ allowlist: [] }, toolOf(DESTRUCTIVE, "never"))).toMatchObject({
      approval: "default",
      requiresApproval: true,
      openWorld: true,
    });
  });
});
