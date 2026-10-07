import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { storedItemDetail, transcriptItemId } from "@reintersect/database/agentTranscript";
import { Array } from "effect";

const FIXTURE_CONVERSATION_ID = "storedoutputconversation";

const FIXTURE_MESSAGE_ID = "storedoutputmessage";

const TEST_LOG_LINE = "✓ src/lib/retry.test.ts > spreads each delay by up to 20% (3 ms)\n";

const STORED_CONNECTOR_TOOLS = [
  { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "effect schema decode unknown" } },
  { tool_slug: "LINEAR_LIST_ISSUES", arguments: { team: "REI", limit: 3 } },
  { tool_slug: "GMAIL_SEND_EMAIL", arguments: { to: "fabia@example.com" } },
];

const SEARCH_RESPONSE = {
  successful: true,
  error: null,
  data: {
    citations: [
      {
        url: "https://effect.website/docs/schema/getting-started/",
        title: "Getting started with Effect Schema",
        publishedDate: "2026-08-14",
        snippet: "Schema.decodeUnknown validates a value it knows nothing about.",
      },
      {
        url: "https://github.com/Effect-TS/effect/discussions/4120",
        title: "decodeUnknown versus decode",
      },
    ],
    answer: "Use Schema.decodeUnknown when the input type is unknown at compile time.",
  },
};

const LIST_RESPONSE = {
  successful: true,
  error: null,
  data: {
    issues: [
      { id: "REI-412", title: "Retry ladder ignores jitter", state: "In Progress" },
      { id: "REI-415", title: "Stop retrying a dead Linear connection", state: "Todo" },
      { id: "REI-418", title: "Name the agent in the error card", state: "Todo" },
    ],
  },
};

export const STORED_CONNECTOR_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      { tool_slug: "COMPOSIO_SEARCH_WEB", index: 0, error: null, response: SEARCH_RESPONSE },
      { tool_slug: "LINEAR_LIST_ISSUES", index: 1, error: null, response: LIST_RESPONSE },
      {
        tool_slug: "GMAIL_SEND_EMAIL",
        index: 2,
        error: "401 Unauthorized: reconnect Gmail to send email.",
        response: null,
      },
    ],
    total_count: 3,
    success_count: 2,
    error_count: 1,
  },
};

export const STORED_OUTPUT_PARTS = {
  nativeConnector: {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "execute-stored",
    state: "output-available",
    input: { tools: STORED_CONNECTOR_TOOLS },
    output: STORED_CONNECTOR_OUTPUT,
  },
  failedConnector: {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "execute-timed-out",
    state: "output-available",
    input: { tools: STORED_CONNECTOR_TOOLS.slice(0, 1) },
    output: "Request timed out.",
  },
  emptyConnector: {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "execute-empty",
    state: "output-available",
    input: { tools: [{ tool_slug: "LINEAR_LIST_ISSUES", arguments: { team: "OPS" } }] },
    output: {
      successful: true,
      error: null,
      data: {
        results: [
          {
            tool_slug: "LINEAR_LIST_ISSUES",
            index: 0,
            error: null,
            response: { successful: true, error: null, data: { issues: [] } },
          },
        ],
        total_count: 1,
        success_count: 1,
        error_count: 0,
      },
    },
  },
  harnessConnector: {
    type: "dynamic-tool",
    toolName: "mcp__harness-tools__ExecuteConnectorTools",
    toolCallId: "toolu_execute_stored",
    state: "output-available",
    providerExecuted: true,
    input: { tools: STORED_CONNECTOR_TOOLS },
    output: STORED_CONNECTOR_OUTPUT,
  },
  harnessMcp: {
    type: "dynamic-tool",
    toolName: "mcp__linear__list_issues",
    toolCallId: "toolu_mcp_stored",
    state: "output-available",
    providerExecuted: true,
    input: { team: "REI", limit: 2000 },
    output: {
      issues: Array.makeBy(2000, (index) => ({
        id: `REI-${index + 1}`,
        title: "Retry ladder ignores jitter under load",
        state: "Todo",
        assignee: "fabia@example.com",
        labels: ["agents", "reliability"],
      })),
    },
  },
  harnessCommand: {
    type: "tool-bash",
    toolCallId: "toolu_bash_stored",
    state: "output-available",
    providerExecuted: true,
    input: { command: "pnpm vitest run --reporter verbose", description: "Run the tests" },
    output: {
      stdout: TEST_LOG_LINE.repeat(6000),
      stderr: "",
      interrupted: false,
      isImage: false,
    },
  },
};

export const STORED_TOOL_METAS = [
  {
    slug: "COMPOSIO_SEARCH_WEB",
    toolName: "Search the web",
    toolkitSlug: "composio_search",
    name: "Composio Search",
  },
  { slug: "LINEAR_LIST_ISSUES", toolName: "List issues", toolkitSlug: "linear", name: "Linear" },
  { slug: "GMAIL_SEND_EMAIL", toolName: "Send an email", toolkitSlug: "gmail", name: "Gmail" },
];

export const reducedDetailPart = (part: unknown) =>
  storedItemDetail({
    itemId: transcriptItemId(FIXTURE_MESSAGE_ID, 0),
    conversationId: FIXTURE_CONVERSATION_ID,
    part: part as TranscriptPart,
  }).detail.part;
