import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
import type { IntegrationInstalledConnector } from "$lib/components/editor/adapters/types";
import { untrustedFence } from "@reintersect/database/agentTranscript";
import { Array, Struct } from "effect";
import {
  STORY_APP_ID,
  storyApprovalRequest,
  storyInputRequest,
} from "$lib/components/agents/integrations/storyFixtures";

const MINUTE_MS = 60_000;

const MCP_TOOL_ERROR = "The tool reported an error. Its message is in the output.";

const NOTION_ERROR_TEXT =
  'Validation failed: the parent page "<Roadmap 2027>" is archived & read-only. Restore it or pick another parent.';

const NOTION_PAGES_CUT_TEXT = Array.makeBy(
  120,
  (index) => `Page ${index + 1}: Launch checklist <v${index + 1}> & sign-off notes`,
).join("\n");

const NOTION_PAGES_CHARS = 214_388;

const STORY_TRUNCATION_NOTE =
  "The output was too large to return in full. This is its structure and its beginning; the member can see all of it. Ask for less (filters, limits or fields) to see the rest.";

interface StoryExecuteItem {
  readonly tool_slug: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly result: Readonly<Record<string, unknown>>;
}

interface StoryExecutePartOptions {
  readonly toolCallId: string;
  readonly items: ReadonlyArray<StoryExecuteItem>;
  readonly state?: string;
  readonly preliminary?: boolean;
}

export const STORY_NOTION_CONNECTOR: IntegrationInstalledConnector = {
  connectorId: "connector-notion",
  slug: "notion",
  name: "Notion",
  app: null,
};

export const STORY_DEPLOYS_CONNECTOR: IntegrationInstalledConnector = {
  connectorId: "connector-deploys",
  slug: "deploys",
  name: "Acme Deploys",
  app: { appId: STORY_APP_ID, slug: "deploys", name: "Acme Deploys", iconAssetId: null },
};

export const STORY_EXECUTE_CONNECTORS = [STORY_NOTION_CONNECTOR, STORY_DEPLOYS_CONNECTOR];

export const STORY_EXECUTE_TOOL_METAS = [
  { slug: "LINEAR_LIST_ISSUES", toolName: "List issues", toolkitSlug: "linear", name: "Linear" },
  { slug: "GMAIL_SEND_EMAIL", toolName: "Send an email", toolkitSlug: "gmail", name: "Gmail" },
  {
    slug: "COMPOSIO_SEARCH_WEB",
    toolName: "Search the web",
    toolkitSlug: "composio_search",
    name: "Composio Search",
  },
];

const STORY_TRUNCATED_TOOL_CALL_ID = "execute-truncated";

export const STORY_FULL_OUTPUT_ID = `${STORY_TRUNCATED_TOOL_CALL_ID}:0`;

const isoAt = (epochMillis: number) => new Date(epochMillis).toISOString();

const approvalSummaryOf = (request: ToolApprovalRequestedOutput) =>
  Struct.omit(request, "status", "approvalId", "expiresAt");

const TOOLKIT_NAMES: Readonly<Record<string, string>> = { linear: "Linear", gmail: "Gmail" };

const composio = (toolkit: string) => ({
  source: "composio",
  toolkit,
  toolkitName: TOOLKIT_NAMES[toolkit] ?? toolkit,
});

const mcp = ({ connectorId, slug, name }: IntegrationInstalledConnector) => ({
  source: "mcp",
  toolkit: slug,
  toolkitName: name,
  connector: { id: connectorId, name },
});

const answered = (data: unknown) => ({ successful: true, data, error: null });

const refused = (error: string) => ({ successful: false, data: null, error });

const PROMOTE_REQUEST = storyApprovalRequest({
  approvalId: "approval-promote",
  appId: undefined,
  connectorId: STORY_DEPLOYS_CONNECTOR.connectorId,
});

const ROLLBACK_REQUEST = storyApprovalRequest({
  approvalId: "approval-rollback",
  appId: undefined,
  connectorId: STORY_DEPLOYS_CONNECTOR.connectorId,
  toolTitle: "Roll back staging",
  summary: "Rolls staging back to web v2.3.9 and drains the canary.",
  arguments: [{ label: "environment", value: "staging" }],
  destructive: true,
});

export const STORY_APPROVALS = {
  promote: PROMOTE_REQUEST.approvalId,
  rollback: ROLLBACK_REQUEST.approvalId,
};

export const STORY_ITEMS = {
  listIssues: {
    tool_slug: "LINEAR_LIST_ISSUES",
    arguments: { team: "REI", limit: 3 },
    result: {
      ...composio("linear"),
      status: "succeeded",
      response: answered({
        issues: [
          { id: "REI-412", title: "Retry ladder ignores jitter", state: "In Progress" },
          { id: "REI-415", title: "Stop retrying a dead Linear connection", state: "Todo" },
        ],
      }),
    },
  },
  sendEmail: {
    tool_slug: "GMAIL_SEND_EMAIL",
    arguments: { to: "fabia@example.com" },
    result: {
      ...composio("gmail"),
      status: "failed",
      error: "401 Unauthorized: reconnect Gmail to send email. Retrying won't help.",
      response: refused("401 Unauthorized: reconnect Gmail to send email."),
    },
  },
  searchPages: {
    tool_slug: "mcp_notion__search_pages",
    arguments: { query: "launch checklist" },
    result: {
      ...mcp(STORY_NOTION_CONNECTOR),
      status: "succeeded",
      response: answered({ pages: [{ id: "page-1", title: "Launch checklist" }] }),
    },
  },
  createPageFailed: {
    tool_slug: "mcp_notion__create_page",
    arguments: { title: "Release notes" },
    result: {
      ...mcp(STORY_NOTION_CONNECTOR),
      status: "failed",
      error: MCP_TOOL_ERROR,
      response: {
        successful: false,
        data: {
          text: untrustedFence({ source: STORY_NOTION_CONNECTOR.name, text: NOTION_ERROR_TEXT }),
        },
        error: MCP_TOOL_ERROR,
      },
    },
  },
  createPageQueued: {
    tool_slug: "mcp_notion__create_page",
    arguments: { title: "Release notes" },
    result: { ...mcp(STORY_NOTION_CONNECTOR), status: "queued" },
  },
  searchPagesRunning: {
    tool_slug: "mcp_notion__search_pages",
    arguments: { query: "release notes" },
    result: { ...mcp(STORY_NOTION_CONNECTOR), status: "running" },
  },
  listIssuesRunning: {
    tool_slug: "LINEAR_LIST_ISSUES",
    arguments: { team: "REI" },
    result: { ...composio("linear"), status: "running" },
  },
  promoteWaiting: {
    tool_slug: "mcp_deploys__promote",
    arguments: { environment: "production", percent: 100 },
    result: {
      ...mcp(STORY_DEPLOYS_CONNECTOR),
      status: "approval-requested",
      approval: {
        approvalId: PROMOTE_REQUEST.approvalId,
        summary: approvalSummaryOf(PROMOTE_REQUEST),
        expiresAt: isoAt(PROMOTE_REQUEST.expiresAt),
      },
    },
  },
  rollbackWaiting: {
    tool_slug: "mcp_deploys__rollback",
    arguments: { environment: "staging" },
    result: {
      ...mcp(STORY_DEPLOYS_CONNECTOR),
      status: "approval-requested",
      approval: {
        approvalId: ROLLBACK_REQUEST.approvalId,
        summary: approvalSummaryOf(ROLLBACK_REQUEST),
        expiresAt: isoAt(ROLLBACK_REQUEST.expiresAt),
      },
    },
  },
  promoteRunning: {
    tool_slug: "mcp_deploys__promote",
    arguments: { environment: "production", percent: 100 },
    result: {
      ...mcp(STORY_DEPLOYS_CONNECTOR),
      status: "running",
      approval: {
        approvalId: PROMOTE_REQUEST.approvalId,
        summary: approvalSummaryOf(PROMOTE_REQUEST),
        expiresAt: isoAt(PROMOTE_REQUEST.expiresAt),
      },
    },
  },
  rollbackDenied: {
    tool_slug: "mcp_deploys__rollback",
    arguments: { environment: "staging" },
    result: {
      ...mcp(STORY_DEPLOYS_CONNECTOR),
      status: "denied",
      error: "The member denied this action.",
      response: refused("The member denied this action."),
      approval: {
        approvalId: ROLLBACK_REQUEST.approvalId,
        summary: approvalSummaryOf(ROLLBACK_REQUEST),
        expiresAt: isoAt(ROLLBACK_REQUEST.expiresAt),
      },
    },
  },
  promoteExpired: {
    tool_slug: "mcp_deploys__promote",
    arguments: { environment: "production", percent: 100 },
    result: {
      ...mcp(STORY_DEPLOYS_CONNECTOR),
      status: "expired",
      error: "Nobody answered the approval in time.",
      response: refused("Nobody answered the approval in time."),
    },
  },
  createPageInput: {
    tool_slug: "mcp_notion__create_page",
    arguments: { title: "Release notes" },
    result: {
      ...mcp(STORY_NOTION_CONNECTOR),
      status: "input-requested",
      input: storyInputRequest({
        requestId: "input-notion",
        connectorId: STORY_NOTION_CONNECTOR.connectorId,
        connectorName: STORY_NOTION_CONNECTOR.name,
        toolTitle: "create_page",
        expiresAt: Date.now() + 9 * MINUTE_MS,
      }),
    },
  },
  createPageNeedsConnection: {
    tool_slug: "mcp_notion__create_page",
    arguments: { title: "Release notes" },
    result: {
      ...mcp(STORY_NOTION_CONNECTOR),
      status: "connection-required",
      connection: { connectorId: STORY_NOTION_CONNECTOR.connectorId },
      response: refused("Notion isn't connected for this member."),
    },
  },
  listIssuesTimedOut: {
    tool_slug: "LINEAR_LIST_ISSUES",
    arguments: { team: "OPS" },
    result: {
      ...composio("linear"),
      status: "timed-out",
      error: "Linear didn't answer within 60 seconds. Retrying may help.",
      response: refused("Timed out after 60 seconds."),
    },
  },
  listIssuesTruncated: {
    tool_slug: "LINEAR_LIST_ISSUES",
    arguments: { team: "REI", limit: 500 },
    result: {
      ...composio("linear"),
      status: "succeeded",
      truncated: { fullOutputId: STORY_FULL_OUTPUT_ID, originalChars: 48_210 },
      response: answered({ issues: { count: 412, fields: ["id", "title", "state", "assignee"] } }),
    },
  },
  searchPagesCut: {
    tool_slug: "mcp_notion__search_pages",
    arguments: { query: "launch checklist" },
    result: {
      ...mcp(STORY_NOTION_CONNECTOR),
      status: "succeeded",
      truncated: { originalChars: NOTION_PAGES_CHARS },
      response: answered({
        truncated: true,
        originalChars: NOTION_PAGES_CHARS,
        note: STORY_TRUNCATION_NOTE,
        shape: { text: `string(${NOTION_PAGES_CHARS - 11})` },
        text: untrustedFence({ source: STORY_NOTION_CONNECTOR.name, text: NOTION_PAGES_CUT_TEXT }),
      }),
    },
  },
} satisfies Record<string, StoryExecuteItem>;

export const storyExecutePart = ({
  toolCallId,
  items,
  state = "output-available",
  preliminary = false,
}: StoryExecutePartOptions) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId,
  state,
  ...(preliminary ? { preliminary } : {}),
  input: {
    tools: Array.map(items, ({ tool_slug, arguments: args }) => ({ tool_slug, arguments: args })),
  },
  output: {
    successful: Array.every(items, ({ result }) => result.status === "succeeded"),
    error: null,
    logId: null,
    data: {
      results: Array.map(items, ({ tool_slug, result }, index) => ({
        index,
        tool_slug,
        ...result,
      })),
    },
  },
});

export const STORY_TRUNCATED_FULL_OUTPUT = {
  issues: Array.makeBy(412, (index) => ({
    id: `REI-${index + 1}`,
    title: "Retry ladder ignores jitter under load",
    state: "Todo",
    assignee: "fabia@example.com",
  })),
};

const TRUNCATED_EXECUTE_PART = storyExecutePart({
  toolCallId: STORY_TRUNCATED_TOOL_CALL_ID,
  items: [STORY_ITEMS.listIssuesTruncated],
});

export const STORY_TRUNCATED_PART = {
  ...TRUNCATED_EXECUTE_PART,
  output: {
    ...TRUNCATED_EXECUTE_PART.output,
    fullOutputs: { [STORY_FULL_OUTPUT_ID]: STORY_TRUNCATED_FULL_OUTPUT },
  },
};

export const STORY_HARNESS_CUT_PART = storyExecutePart({
  toolCallId: "toolu_execute_cut",
  items: [STORY_ITEMS.searchPagesCut],
});
