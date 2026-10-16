import type { ToolProvider } from "./multiExecuteActivity";
import type { ConnectorItemView, ExecutePartSource } from "./types";
import { describe, expect, it } from "vitest";
import { getConnectorItemActivity } from "./connectorItemActivity";
import { STORY_EXECUTE_CONNECTORS, STORY_ITEMS, storyExecutePart } from "./connectorItemFixtures";
import { connectorItemsOf } from "./connectorItems";
import { mcpToolProviderOf } from "./mcpToolProviders";

const LINEAR: ToolProvider = { toolkitSlug: "linear", name: "Linear", toolName: "List issues" };

const GMAIL: ToolProvider = { toolkitSlug: "gmail", name: "Gmail", toolName: "Send an email" };

const itemOf = (item: (typeof STORY_ITEMS)[keyof typeof STORY_ITEMS]) => {
  const [view] = connectorItemsOf(
    storyExecutePart({
      toolCallId: "execute-label",
      preliminary: true,
      items: [item],
    }) as ExecutePartSource,
  );

  if (view === undefined) throw new Error("The fixture has no item");

  return view;
};

const labelOf = (item: ConnectorItemView, provider?: ToolProvider) =>
  getConnectorItemActivity({ item, provider, call: undefined }).label;

const mcpProviderOf = (item: ConnectorItemView) =>
  mcpToolProviderOf(item.toolSlug, STORY_EXECUTE_CONNECTORS);

describe("getConnectorItemActivity", () => {
  it("names the catalog app and tool for each running and settled state", () => {
    expect(labelOf(itemOf(STORY_ITEMS.listIssuesRunning), LINEAR)).toBe(
      "Using list issues in Linear…",
    );
    expect(labelOf(itemOf(STORY_ITEMS.listIssues), LINEAR)).toBe("Used list issues in Linear.");
    expect(labelOf(itemOf(STORY_ITEMS.sendEmail), GMAIL)).toBe(
      "Couldn't use send an email in Gmail.",
    );
    expect(labelOf(itemOf(STORY_ITEMS.listIssuesTimedOut), LINEAR)).toBe(
      "Linear took too long to run list issues.",
    );
  });

  it("names an MCP item by its connector, not the connected apps", () => {
    const queued = itemOf(STORY_ITEMS.createPageQueued);
    const used = itemOf(STORY_ITEMS.searchPages);

    expect(labelOf(queued, mcpProviderOf(queued))).toBe("Waiting to use create page in Notion…");
    expect(labelOf(used, mcpProviderOf(used))).toBe("Used search pages in Notion.");
    expect(
      getConnectorItemActivity({ item: used, provider: mcpProviderOf(used), call: undefined }).icon,
    ).toEqual({ type: "connector", name: "Notion", appId: undefined, iconAssetId: null });
  });

  it("falls back to the connector the envelope names when the workspace list lacks it", () => {
    expect(labelOf(itemOf(STORY_ITEMS.searchPages))).toBe("Used search pages in Notion.");
  });

  it("takes the app name the envelope carries before any catalog lookup", () => {
    const item = itemOf(STORY_ITEMS.listIssues);
    const stale: ToolProvider = { toolkitSlug: "linear", name: "Linear (old)" };

    expect(labelOf(item)).toBe("Used list issues in Linear.");
    expect(labelOf(item, stale)).toBe("Used list issues in Linear.");
    expect(labelOf({ ...item, toolkitName: undefined }, stale)).toBe(
      "Used list issues in Linear (old).",
    );
  });

  it("asks for approval, input and a connection per item", () => {
    expect(labelOf(itemOf(STORY_ITEMS.promoteWaiting))).toBe(
      "Waiting for approval to run Promote to production",
    );
    expect(labelOf(itemOf(STORY_ITEMS.createPageInput))).toBe("Waiting for an answer to Notion");
    expect(labelOf(itemOf(STORY_ITEMS.createPageNeedsConnection))).toBe(
      "Needed a connection to Notion.",
    );
    expect(
      getConnectorItemActivity({
        item: itemOf(STORY_ITEMS.promoteWaiting),
        provider: undefined,
        call: undefined,
      }).icon,
    ).toEqual({ type: "approval" });
  });

  it("starts a denied or expired sentence with a capital", () => {
    expect(labelOf(itemOf(STORY_ITEMS.rollbackDenied))).toBe("Roll back staging was denied.");
    expect(labelOf(itemOf(STORY_ITEMS.promoteExpired))).toBe("Promote expired without an answer.");
  });

  it("hands a web search item to the web search wording", () => {
    const item = itemOf(STORY_ITEMS.listIssues);
    const call = { index: 0, toolSlug: "COMPOSIO_SEARCH_WEB", query: "launch day", sources: [] };

    expect(getConnectorItemActivity({ item, provider: undefined, call }).label).toBe(
      "Searched the web for launch day.",
    );
  });
});
