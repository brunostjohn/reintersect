import type { StoredConnectorOutput } from "./types.ts";
import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { connectorOutputSummary } from "./connectorOutput.ts";
import { ConnectorExecuteEnvelope, ConnectorExecuteOutput } from "./executeEnvelope.ts";
import { connectorToolPayload } from "./previewConnectors.ts";

const MARKER = { outputStored: true, bytes: 100 } as const;

const OLD_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        tool_slug: "COMPOSIO_SEARCH_WEB",
        index: 0,
        error: null,
        response: {
          successful: true,
          error: null,
          data: { citations: [{ url: "https://example.com/effect", title: "Effect" }] },
        },
      },
      { tool_slug: "GMAIL_SEND_EMAIL", index: 1, error: "401 Unauthorized", response: null },
    ],
    total_count: 2,
    success_count: 1,
    error_count: 1,
  },
};

const APPROVAL = {
  approvalId: "approval-1",
  expiresAt: "1970-01-01T00:15:00.000Z",
  summary: {
    appName: "Linear",
    connectorId: "connector-linear",
    toolTitle: "create_issue",
    summary: "Create an issue",
    arguments: [{ label: "title", value: "Fix login" }],
    destructive: false,
  },
};

const NEW_OUTPUT = {
  successful: false,
  error: null,
  logId: null,
  data: {
    results: [
      {
        index: 0,
        tool_slug: "LINEAR_LIST_ISSUES",
        source: "composio",
        toolkit: "linear",
        toolkitName: "Linear",
        status: "succeeded",
        response: {
          successful: true,
          data: { truncated: true, originalChars: 30_000, preview: "{" },
          error: null,
        },
        truncated: { fullOutputId: "call-1:0", originalChars: 30_000 },
      },
      {
        index: 1,
        tool_slug: "mcp_linear__create_issue",
        source: "mcp",
        toolkit: "linear",
        toolkitName: "Linear",
        connector: { id: "connector-linear", name: "Linear" },
        status: "denied",
        response: { successful: false, data: null, error: "The member denied this action." },
        error: "The member denied this action.",
        approval: APPROVAL,
      },
      {
        index: 2,
        tool_slug: "mcp_notion__search",
        source: "mcp",
        toolkit: "notion",
        toolkitName: "Notion",
        connector: { id: "connector-notion", name: "Notion" },
        status: "connection-required",
        response: { successful: false, data: null, error: "Connect Notion first." },
        connection: { connectorId: "connector-notion" },
      },
    ],
  },
  fullOutputs: { "call-1:0": { issues: [] } },
};

const summaryOf = (output: unknown) =>
  connectorOutputSummary({ output, marker: MARKER }) as StoredConnectorOutput;

describe("execute envelope", () => {
  it("summarises an old Composio envelope exactly as before", () => {
    const summary = summaryOf(OLD_OUTPUT);
    const [searched, failed] = summary.data.results;

    expect(Object.keys(searched ?? {}).sort()).toEqual([
      "index",
      "itemCount",
      "preview",
      "response",
      "successful",
      "tool_slug",
    ]);
    expect(searched).toMatchObject({
      index: 0,
      tool_slug: "COMPOSIO_SEARCH_WEB",
      successful: true,
      itemCount: 1,
      response: { data: { citations: [{ url: "https://example.com/effect", title: "Effect" }] } },
    });
    expect(failed).toEqual({
      index: 1,
      tool_slug: "GMAIL_SEND_EMAIL",
      successful: false,
      error: "401 Unauthorized",
    });
    expect(summary).toMatchObject({
      successful: true,
      data: { total_count: 2, success_count: 1, error_count: 1 },
      ...MARKER,
    });
  });

  it("carries the additive item fields into the stored summary and leaves full outputs out", () => {
    const summary = summaryOf(NEW_OUTPUT);
    const [listed, denied, connect] = summary.data.results;

    expect(listed).toMatchObject({
      status: "succeeded",
      source: "composio",
      toolkit: "linear",
      toolkitName: "Linear",
      successful: true,
      truncated: { fullOutputId: "call-1:0", originalChars: 30_000 },
    });
    expect(denied).toMatchObject({
      status: "denied",
      successful: false,
      connector: { id: "connector-linear", name: "Linear" },
      approval: APPROVAL,
    });
    expect(connect).toMatchObject({
      status: "connection-required",
      successful: false,
      connection: { connectorId: "connector-notion" },
    });
    expect(JSON.stringify(summary)).not.toContain("fullOutputs");
  });

  it("decodes old and new envelopes with the lenient reader schema", () => {
    const old = Schema.decodeUnknownOption(ConnectorExecuteOutput)(OLD_OUTPUT);
    const fresh = Schema.decodeUnknownOption(ConnectorExecuteOutput)(NEW_OUTPUT);

    expect(Option.map(old, ({ data }) => data?.results?.map(({ status }) => status))).toEqual(
      Option.some([undefined, undefined]),
    );
    expect(Option.map(fresh, ({ data }) => data?.results?.map(({ status }) => status))).toEqual(
      Option.some(["succeeded", "denied", "connection-required"]),
    );
  });

  it("accepts the producer envelope only with the new item fields present", () => {
    expect(Option.isSome(Schema.decodeUnknownOption(ConnectorExecuteEnvelope)(NEW_OUTPUT))).toBe(
      true,
    );
    expect(Option.isNone(Schema.decodeUnknownOption(ConnectorExecuteEnvelope)(OLD_OUTPUT))).toBe(
      true,
    );
  });

  it("keeps item status, provider and a short error in the slim preview, and old previews unchanged", () => {
    const fresh = connectorToolPayload({
      type: "tool-ExecuteConnectorTools",
      state: "output-available",
      output: NEW_OUTPUT,
    });
    const old = connectorToolPayload({
      type: "tool-ExecuteConnectorTools",
      state: "output-available",
      input: {
        tools: [
          { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "effect" } },
          { tool_slug: "GMAIL_SEND_EMAIL", arguments: { to: "fabia@example.com" } },
        ],
      },
      output: OLD_OUTPUT,
    });

    expect(Option.map(fresh, ({ output }) => output)).toEqual(
      Option.some({
        data: {
          results: [
            {
              index: 0,
              source: "composio",
              toolkit: "linear",
              toolkitName: "Linear",
              status: "succeeded",
              truncated: { fullOutputId: "call-1:0", originalChars: 30_000 },
            },
            {
              index: 1,
              source: "mcp",
              toolkit: "linear",
              toolkitName: "Linear",
              connector: { id: "connector-linear", name: "Linear" },
              status: "denied",
              error: "The member denied this action.",
              approval: { approvalId: "approval-1" },
            },
            {
              index: 2,
              source: "mcp",
              toolkit: "notion",
              toolkitName: "Notion",
              connector: { id: "connector-notion", name: "Notion" },
              status: "connection-required",
            },
          ],
        },
      }),
    );
    expect(Option.map(old, ({ output }) => output)).toEqual(
      Option.some({
        data: {
          results: [
            {
              index: 0,
              response: {
                data: { citations: [{ url: "https://example.com/effect", title: "Effect" }] },
              },
            },
            { index: 1 },
          ],
        },
      }),
    );
  });
});
