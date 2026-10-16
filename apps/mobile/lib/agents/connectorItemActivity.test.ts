import type { ConnectorItem, ConnectorProvider } from "./types";
import { connectorItemActivity } from "./connectorItemActivity";

const LINEAR: ConnectorProvider = {
  name: "Linear",
  toolkitSlug: "linear",
  toolName: "List issues",
  webSearch: false,
};

const WEB_SEARCH: ConnectorProvider = { name: "", toolkitSlug: "composio_search", webSearch: true };

const item = (fields: Partial<ConnectorItem> & Pick<ConnectorItem, "status">): ConnectorItem => ({
  index: 0,
  source: "composio",
  toolSlug: "LINEAR_LIST_ISSUES",
  toolkit: "linear",
  ...fields,
});

const labelOf = (fields: Partial<ConnectorItem> & Pick<ConnectorItem, "status">) =>
  connectorItemActivity({ item: item(fields), provider: LINEAR, sources: [] });

it("names the tool and app for every settled and running status", () => {
  expect(labelOf({ status: "queued" })).toMatchObject({ icon: "provider", failed: false });
  expect(labelOf({ status: "queued" }).label).toContain("list issues");
  expect(labelOf({ status: "running" }).label).toMatch(/list issues.*Linear…$/u);
  expect(labelOf({ status: "succeeded" }).label).toBe("Used list issues in Linear.");
  expect(labelOf({ status: "failed" })).toMatchObject({
    icon: "alert",
    failed: true,
    label: "Couldn't use list issues in Linear.",
  });
  expect(labelOf({ status: "timed-out" })).toMatchObject({ icon: "alert", failed: true });
  expect(labelOf({ status: "denied" })).toMatchObject({
    icon: "ban",
    label: "List issues was denied.",
  });
  expect(labelOf({ status: "expired" })).toMatchObject({
    icon: "clock",
    label: "List issues expired without an answer.",
  });
});

it("asks for approval, input and connections by name", () => {
  expect(
    labelOf({
      status: "approval-requested",
      approval: {
        approvalId: "approval-1",
        expiresAt: 1,
        summary: {
          appName: "Linear",
          toolTitle: "Create issue",
          summary: "",
          arguments: [],
          destructive: false,
        },
      },
    }),
  ).toMatchObject({ icon: "approval", label: "Waiting for approval to run Create issue" });
  expect(labelOf({ status: "input-requested" })).toMatchObject({
    icon: "input",
    label: "Waiting for an answer to Linear",
  });
  expect(
    labelOf({ status: "connection-required", connection: { connectorId: "connector-1" } }).label,
  ).toBe("Needed a connection to Linear.");
  expect(
    labelOf({
      status: "connection-required",
      connection: { connectorId: "connector-1", requiredScope: "write" },
    }).label,
  ).toBe("Needed more access to Linear.");
});

it("falls back to the MCP connector name and the tool slug without metadata", () => {
  const activity = connectorItemActivity({
    item: item({
      status: "succeeded",
      source: "mcp",
      toolSlug: "mcp_notion__search_pages",
      toolkit: "notion",
      toolName: "search pages",
      connector: { id: "connector-2", name: "Notion" },
    }),
    provider: undefined,
    sources: [],
  });

  expect(activity.label).toBe("Used search pages in Notion.");
});

it("describes web searches with their query or the pages read", () => {
  const searching = connectorItemActivity({
    item: item({ status: "running", toolSlug: "COMPOSIO_SEARCH_WEB", query: "effect schema" }),
    provider: WEB_SEARCH,
    sources: [],
  });
  const read = connectorItemActivity({
    item: item({ status: "succeeded", toolSlug: "COMPOSIO_SEARCH_FETCH_URL" }),
    provider: WEB_SEARCH,
    sources: [{ url: "https://effect.website/docs", hostname: "effect.website" }],
  });

  expect(searching).toMatchObject({
    icon: "search",
    label: "Searching the web for effect schema…",
  });
  expect(searching.parts?.[1]).toEqual({ text: "effect schema", kind: "phrase" });
  expect(read).toMatchObject({ icon: "read", label: "Read effect.website." });
});

it("names the app from the envelope before the catalog lookup", () => {
  const stale: ConnectorProvider = { ...LINEAR, name: "Linear (old)" };

  expect(
    connectorItemActivity({
      item: item({ status: "succeeded", toolkitName: "Linear" }),
      provider: stale,
      sources: [],
    }).label,
  ).toBe("Used list issues in Linear.");
  expect(
    connectorItemActivity({ item: item({ status: "succeeded" }), provider: stale, sources: [] })
      .label,
  ).toBe("Used list issues in Linear (old).");
});
