import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
import type { IntegrationToolPart } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  integrationToolKindOf,
  isIntegrationToolPart,
  noticeToneOf,
  offeredArgumentLines,
  pendingRequestParts,
  safeExternalUrl,
  settledOutputOf,
  toolDisplayName,
} from "./integrationToolParts";
import {
  ACTION_TYPE,
  MCP_TYPE,
  storyApprovalRequest,
  storyInputRequest,
  storyPart,
} from "./storyFixtures";

describe("integrationToolKindOf", () => {
  it("reads insert, action and MCP tool keys", () => {
    expect(integrationToolKindOf("tool-integration_insert_deploys_go-no-go")).toEqual(
      Option.some({ kind: "insert", slug: "deploys", blockType: "go-no-go" }),
    );
    expect(integrationToolKindOf("tool-integration_action_deploys_go-no-go_promote_now")).toEqual(
      Option.some({
        kind: "action",
        slug: "deploys",
        blockType: "go-no-go",
        action: "promote_now",
      }),
    );
    expect(integrationToolKindOf("tool-mcp_linear__create_issue")).toEqual(
      Option.some({ kind: "mcp", slug: "linear", tool: "create_issue" }),
    );
  });

  it("reads the dev install's insert tool key like the workspace one", () => {
    expect(integrationToolKindOf("tool-integration_insert_deploys_go-no-go_dev")).toEqual(
      Option.some({ kind: "insert", slug: "deploys", blockType: "go-no-go" }),
    );
    expect(isIntegrationToolPart({ type: "tool-integration_insert_deploys_go-no-go_dev" })).toBe(
      true,
    );
  });

  it("reads the dev install's action tool key without the suffix in the action name", () => {
    expect(
      integrationToolKindOf("tool-integration_action_deploys_go-no-go_promote_now_dev"),
    ).toEqual(
      Option.some({
        kind: "action",
        slug: "deploys",
        blockType: "go-no-go",
        action: "promote_now",
      }),
    );
  });

  it("leaves every other tool alone", () => {
    expect(Option.isNone(integrationToolKindOf("tool-createConnection"))).toBe(true);
    expect(Option.isNone(integrationToolKindOf("tool-ExecuteConnectorTools"))).toBe(true);
    expect(isIntegrationToolPart({ type: "tool-mcp_linear__search" })).toBe(true);
    expect(isIntegrationToolPart({ type: "reasoning" })).toBe(false);
  });
});

describe("settledOutputOf", () => {
  it("ignores preliminary outputs and unsettled parts", () => {
    const base = { type: "tool-mcp_linear__search", toolCallId: "call-1" } as const;

    expect(
      settledOutputOf({ ...base, state: "output-available", preliminary: true, output: 1 }),
    ).toBe(undefined);
    expect(settledOutputOf({ ...base, state: "input-available" })).toBe(undefined);
    expect(settledOutputOf({ ...base, state: "output-available", output: 2 })).toBe(2);
  });
});

describe("presentation helpers", () => {
  it("turns tool names into words", () => {
    expect(toolDisplayName("create_issue")).toBe("create issue");
    expect(toolDisplayName("go-no-go")).toBe("go no go");
  });

  it("maps notice tones onto the closed set", () => {
    expect(noticeToneOf("success")).toBe("success");
    expect(noticeToneOf("error")).toBe("danger");
    expect(noticeToneOf("sparkly")).toBe("neutral");
  });

  it("lists the offered argument variants", () => {
    expect(offeredArgumentLines([{ env: "prod", percent: 25 }, { env: "staging" }])).toEqual([
      'env: "prod", percent: 25',
      'env: "staging"',
    ]);
  });

  it("only opens https links", () => {
    expect(safeExternalUrl("https://deploys.example.com/1")).toEqual(
      Option.some("https://deploys.example.com/1"),
    );
    expect(Option.isNone(safeExternalUrl("javascript:alert(1)"))).toBe(true);
    expect(Option.isNone(safeExternalUrl("not a url"))).toBe(true);
  });
});

describe("pendingRequestParts", () => {
  const waitingApproval = storyPart({
    type: ACTION_TYPE,
    toolCallId: "call-approval",
    state: "output-available",
    preliminary: true,
    output: storyApprovalRequest(),
  });
  const waitingInput = storyPart({
    type: MCP_TYPE,
    toolCallId: "call-input",
    state: "output-available",
    preliminary: true,
    output: storyInputRequest(),
  });
  const finished = storyPart({
    type: MCP_TYPE,
    toolCallId: "call-done",
    state: "output-available",
    output: { status: "completed", isError: false, text: "Done", truncated: false },
  });
  const preview = storyPart({
    type: ACTION_TYPE,
    toolCallId: "call-approval",
    state: "output-available",
  });
  const items = (...parts: ReadonlyArray<IntegrationToolPart>) =>
    parts.map((part, partIndex) => ({ part, partIndex })) as unknown as IndexedChainPart[];

  it("finds the approvals and input requests still waiting on the member", () => {
    expect(
      pendingRequestParts(items(finished, waitingApproval, waitingInput), new Map()).map(
        ({ part, partIndex }) => [partIndex, part.toolCallId],
      ),
    ).toEqual([
      [1, "call-approval"],
      [2, "call-input"],
    ]);
  });

  it("reads the full live part when the chain only holds its preview", () => {
    expect(
      pendingRequestParts(
        items(preview),
        new Map([[0, waitingApproval as unknown as ChainPart]]),
      ).map(({ part }) => part.toolCallId),
    ).toEqual(["call-approval"]);
  });
});
