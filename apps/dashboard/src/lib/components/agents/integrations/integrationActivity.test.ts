import type { IntegrationToolKind, IntegrationToolPart } from "./types";
import { describe, expect, it } from "vitest";
import { actionFailureLine, insertFailureLine, integrationActivityOf } from "./integrationActivity";
import { storyInputRequest } from "./storyFixtures";

const INSERT: IntegrationToolKind = { kind: "insert", slug: "deploys", blockType: "go-no-go" };

const ACTION: IntegrationToolKind = {
  kind: "action",
  slug: "deploys",
  blockType: "go-no-go",
  action: "promote",
};

const MCP: IntegrationToolKind = { kind: "mcp", slug: "linear", tool: "create_issue" };

const part = (fields: Partial<IntegrationToolPart>): IntegrationToolPart => ({
  type: "tool-integration_insert_deploys_go-no-go",
  toolCallId: "call-1",
  state: "input-available",
  ...fields,
});

const INSERTED = {
  status: "inserted",
  block: {
    blockId: "block-1",
    appId: "app-1",
    blockType: "go-no-go",
    title: "Go/no-go",
    summary: "Promote web v2.4.0?",
  },
  revision: 1,
  tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Promote web v2.4.0?" }, content: [] },
  text: "Promote web v2.4.0?",
};

describe("integrationActivityOf", () => {
  it("narrates a block insert from start to finish", () => {
    expect(integrationActivityOf({ kind: INSERT, part: part({}), names: {} })).toEqual({
      icon: "block",
      label: "Preparing a block…",
    });
    expect(
      integrationActivityOf({
        kind: INSERT,
        part: part({ state: "output-available", output: INSERTED }),
        names: {},
      }),
    ).toEqual({ icon: "block", label: "Prepared the Go/no-go block." });
    expect(
      integrationActivityOf({
        kind: INSERT,
        part: part({ state: "output-available", output: { status: "failed", reason: "failed" } }),
        names: {},
      }).icon,
    ).toBe("alert");
  });

  it("names the action and the app it ran in", () => {
    const ran = integrationActivityOf({
      kind: ACTION,
      part: part({ state: "output-available", output: { status: "completed", blockId: "b" } }),
      names: { appName: "Deploys" },
    });

    expect(ran).toEqual({ icon: "action", label: "Ran promote in Deploys." });
  });

  it("shows a waiting approval ahead of the tool's own state", () => {
    expect(
      integrationActivityOf({
        kind: MCP,
        part: part({ state: "output-available", preliminary: true }),
        names: { connectorName: "Linear" },
        approval: { status: "pending", toolTitle: "Create issue" },
      }),
    ).toEqual({ icon: "approval", label: "Waiting for approval to run Create issue" });
  });

  it("reads a refusal from the final output", () => {
    expect(
      integrationActivityOf({
        kind: ACTION,
        part: part({
          state: "output-available",
          output: { status: "denied", approvalId: "approval-1", message: "The member said no." },
        }),
        names: {},
      }),
    ).toEqual({ icon: "denied", label: "promote was denied." });
  });

  it("explains what an MCP tool needed", () => {
    const labelOf = (output: unknown) =>
      integrationActivityOf({
        kind: MCP,
        part: part({ state: "output-available", output }),
        names: { connectorName: "Linear" },
      }).label;

    expect(labelOf({ status: "completed", isError: false })).toBe("Used create issue in Linear.");
    expect(labelOf({ status: "scope-required" })).toBe("Needed more access to Linear.");
    expect(labelOf({ status: "input-required" })).toBe(
      "Linear asked for details that weren't given.",
    );
  });

  it("says when a connector is waiting for the member's answer", () => {
    expect(
      integrationActivityOf({
        kind: MCP,
        part: part({ state: "output-available", preliminary: true, output: storyInputRequest() }),
        names: { connectorName: "Linear" },
      }),
    ).toEqual({ icon: "approval", label: "Waiting for an answer to Linear" });
  });
});

describe("failure lines", () => {
  it("explains insert and action failures calmly", () => {
    expect(insertFailureLine("read-only-circle")).toBe(
      "That circle is read-only, so the block wasn't prepared.",
    );
    expect(actionFailureLine("stale")).toBe("The block changed before the action ran.");
  });
});
