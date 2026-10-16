import type { TranscriptPendingClientTool } from "@reintersect/database/agentTranscript";
import { TOOL_PART_STATES } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import {
  blockedConnectionLine,
  connectionToolkitOf,
  getConnectionActivity,
  getPendingConnectionSlug,
  getPendingConnector,
} from "./connectionActivity";

type ConnectionPart = Parameters<typeof getConnectionActivity>[0];

const CONNECTION_OUTCOMES = ["connected", "alreadyConnected", "cancelled", "failed"] as const;

const connectionPart = (
  state: string,
  outcome: (typeof CONNECTION_OUTCOMES)[number] = "connected",
  reason = "The user closed the popup.",
  toolkitSlug = "gmail",
) =>
  ({
    type: "tool-createConnection",
    state,
    toolCallId: "connect-1",
    input: { toolkitSlug },
    output: state === "output-available" ? { outcome, reason } : undefined,
  }) as unknown as ConnectionPart;

const mcpPart = (state: string, input: Record<string, string>, output?: unknown) =>
  ({
    type: "tool-createConnection",
    state,
    toolCallId: "connect-2",
    input,
    output,
  }) as unknown as ConnectionPart;

const pending = (
  input: unknown,
  type: TranscriptPendingClientTool["type"] = "tool-createConnection",
) => ({ toolCallId: "pending-1", type, input }) as TranscriptPendingClientTool;

const GMAIL_TOOLKIT = { slug: "gmail", name: "Gmail" };

const LINEAR_CONNECTOR = { slug: "", name: "Linear" };

const TERMINAL_PUNCTUATION = /[.?…]$/;

describe("getConnectionActivity", () => {
  it("presents web search before its metadata loads", () => {
    expect(
      getConnectionActivity(
        connectionPart("input-available", "connected", undefined, "composio_search"),
        undefined,
      ),
    ).toStrictEqual({ icon: { type: "search" }, label: "Requesting access to Web search…" });
  });

  it("stays open-ended while the connection is still pending", () => {
    expect(getConnectionActivity(connectionPart("input-available"), GMAIL_TOOLKIT).label).toBe(
      "Requesting access to Gmail…",
    );
    expect(getConnectionActivity(connectionPart("approval-requested"), GMAIL_TOOLKIT).label).toBe(
      "Requesting access to Gmail…",
    );
  });

  it("names the toolkit slug of an app target before its metadata loads", () => {
    expect(getConnectionActivity(connectionPart("input-available"), undefined)).toStrictEqual({
      icon: { type: "toolkit", name: "gmail", toolkitSlug: "gmail" },
      label: "Requesting access to gmail…",
    });
  });

  it("closes the sentence on every settled outcome", () => {
    const label = (outcome: (typeof CONNECTION_OUTCOMES)[number]) =>
      getConnectionActivity(connectionPart("output-available", outcome), GMAIL_TOOLKIT).label;

    expect(label("connected")).toBe("Connected Gmail.");
    expect(label("alreadyConnected")).toBe("Gmail was already connected.");
    expect(label("cancelled")).toBe("Declined to connect Gmail.");
    expect(getConnectionActivity(connectionPart("output-error"), GMAIL_TOOLKIT).label).toBe(
      "Connection request failed.",
    );
  });

  it("does not double the period on a failure reason that already ends one", () => {
    const failureLabel = (reason: string) =>
      getConnectionActivity(connectionPart("output-available", "failed", reason), GMAIL_TOOLKIT)
        .label;

    expect(failureLabel("The user closed the popup.")).toBe(
      "Couldn't connect Gmail: The user closed the popup.",
    );
    expect(failureLabel("The user closed the popup")).toBe(
      "Couldn't connect Gmail: The user closed the popup.",
    );
  });

  it("names the MCP connector and asks for more access when a scope is missing", () => {
    expect(
      getConnectionActivity(mcpPart("input-available", { connectorId: "c1" }), LINEAR_CONNECTOR),
    ).toStrictEqual({ icon: { type: "connection" }, label: "Requesting access to Linear…" });
    expect(
      getConnectionActivity(
        mcpPart("input-available", { connectorId: "c1", scope: "issues:write" }),
        LINEAR_CONNECTOR,
      ).label,
    ).toBe("Requesting more access to Linear…");
    expect(
      getConnectionActivity(
        mcpPart(
          "output-available",
          { connectorId: "c1", scope: "issues:write" },
          { connectorId: "c1", outcome: "connected" },
        ),
        LINEAR_CONNECTOR,
      ).label,
    ).toBe("Granted more access to Linear.");
    expect(
      getConnectionActivity(
        mcpPart(
          "output-available",
          { connectorId: "c1" },
          { connectorId: "c1", outcome: "failed", reason: "Connecting did not finish." },
        ),
        LINEAR_CONNECTOR,
      ).label,
    ).toBe("Couldn't connect Linear.");
  });

  it("keeps the connector icon for an MCP target whose name has not loaded", () => {
    expect(
      getConnectionActivity(mcpPart("input-available", { connectorId: "c1" }), undefined),
    ).toStrictEqual({ icon: { type: "connection" }, label: "Requesting access to an app…" });
  });

  it("settles calmly when a stored preview dropped the outcome", () => {
    const preview = {
      type: "tool-createConnection",
      state: "output-available",
      toolCallId: "connect-3",
      input: { purpose: "file the bug" },
      output: {},
    } as unknown as ConnectionPart;

    expect(getConnectionActivity(preview, undefined).label).toBe("Requested access to an app.");
  });

  it.each(
    TOOL_PART_STATES.flatMap((state) =>
      CONNECTION_OUTCOMES.flatMap((outcome) => [
        {
          name: `named.${outcome}.${state}`,
          activity: getConnectionActivity(connectionPart(state, outcome), GMAIL_TOOLKIT),
        },
        {
          name: `unnamed.${outcome}.${state}`,
          activity: getConnectionActivity(connectionPart(state, outcome), undefined),
        },
      ]),
    ),
  )("ends $name in a period or an ellipsis", ({ activity }) => {
    expect(activity.label).toMatch(TERMINAL_PUNCTUATION);
  });

  it("labels a connection whose outcome or reason is missing", () => {
    expect(
      getConnectionActivity(
        mcpPart("output-available", { toolkitSlug: "gmail" }, {}),
        GMAIL_TOOLKIT,
      ).label,
    ).toBe("Requested access to Gmail.");
    expect(
      getConnectionActivity(
        mcpPart("output-available", { toolkitSlug: "gmail" }, { outcome: "failed" }),
        GMAIL_TOOLKIT,
      ).label,
    ).toBe("Connection request failed.");
  });
});

describe("connectionToolkitOf", () => {
  const lookups = {
    toolkitName: (slug: string) => (slug === "gmail" ? "Gmail" : undefined),
    connectorName: (connectorId: string) => (connectorId === "c1" ? "Linear" : undefined),
  };

  it("resolves an app target by its toolkit slug", () => {
    expect(connectionToolkitOf(connectionPart("input-available"), lookups)).toStrictEqual(
      GMAIL_TOOLKIT,
    );
  });

  it("resolves an MCP target by its connector, never by a toolkit slug", () => {
    expect(
      connectionToolkitOf(mcpPart("input-available", { connectorId: "c1" }), lookups),
    ).toStrictEqual(LINEAR_CONNECTOR);
    expect(
      connectionToolkitOf(mcpPart("input-available", { connectorId: "c1", toolkitSlug: "gmail" }), {
        toolkitName: lookups.toolkitName,
      }),
    ).toBeUndefined();
  });

  it("waits for the input to finish streaming and for a name to resolve", () => {
    expect(connectionToolkitOf(connectionPart("input-streaming"), lookups)).toBeUndefined();
    expect(
      connectionToolkitOf(connectionPart("input-available", "connected", "", "linear"), lookups),
    ).toBeUndefined();
  });
});

describe("pending connection targets", () => {
  it("reads an app target's toolkit and never treats it as a connector", () => {
    const tool = pending({ toolkitSlug: "linear", purpose: "file it" });

    expect(getPendingConnectionSlug(tool)).toBe("linear");
    expect(getPendingConnector(tool)).toBeUndefined();
  });

  it("reads an MCP target's connector and scope and never a toolkit slug", () => {
    const tool = pending({ connectorId: "c1", scope: "issues:write", purpose: "file it" });

    expect(getPendingConnector(tool)).toStrictEqual({
      kind: "mcp",
      connectorId: "c1",
      scope: "issues:write",
    });
    expect(getPendingConnectionSlug(tool)).toBeUndefined();
  });

  it("is empty for another tool, a missing target or no tool", () => {
    expect(getPendingConnectionSlug(pending({ toolkitSlug: "linear" }, "tool-multiChoice"))).toBe(
      undefined,
    );
    expect(getPendingConnectionSlug(pending({ purpose: "file it" }))).toBeUndefined();
    expect(getPendingConnector(pending({ connectorId: 7 }))).toBeUndefined();
    expect(getPendingConnector(undefined)).toBeUndefined();
  });
});

describe("blockedConnectionLine", () => {
  it("keys an app target on its slug and an MCP target on its connector and scope", () => {
    expect(
      blockedConnectionLine({
        tool: pending({ toolkitSlug: "linear", purpose: "file it" }),
        toolkitName: "Linear",
      }),
    ).toStrictEqual({ text: "Needs access to Linear", key: "blocked:connection:linear" });
    expect(
      blockedConnectionLine({
        tool: pending({ connectorId: "c1", scope: "issues:write", purpose: "file it" }),
        toolkitName: undefined,
        connectorName: "Linear",
      }),
    ).toStrictEqual({ text: "Needs more access to Linear", key: "blocked:mcp:c1:issues:write" });
  });
});
