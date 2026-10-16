import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
import type {
  IntegrationActionOutput,
  IntegrationInsertOutput,
  McpInputRequestedOutput,
} from "@reintersect/background-jobs/ai/integrations";
import type { BlockUiDocument, BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationToolPart } from "./types";

const MINUTE_MS = 60_000;

export const STORY_APP_ID = "app-story";

export const STORY_CONNECTOR_ID = "connector-story";

export const STORY_PLACED_BLOCK_ID = "block-placed-story";

const text = (value: string): BlockUiNode => ({ type: "text", text: value });

const line = (value: string, attrs?: Readonly<Record<string, unknown>>): BlockUiNode => ({
  type: "uiText",
  ...(attrs === undefined ? {} : { attrs }),
  content: [text(value)],
});

export const STORY_DEPLOY_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Promote web v2.4.0 to production?" },
  content: [
    {
      type: "uiHeader",
      content: [{ type: "uiHeaderTitle", content: [text("Promote web v2.4.0 to production?")] }],
    },
    line("The canary held a 0.2% error rate for the full 25% window."),
    line("Requested by Maya for the Friday release.", { muted: true }),
  ],
};

export const STORY_MEMBER_PREVIEW_TREE: BlockUiDocument = {
  ...STORY_DEPLOY_TREE,
  content: [
    ...STORY_DEPLOY_TREE.content,
    {
      type: "uiCallout",
      attrs: { tone: "warning" },
      content: [line("Only you see this: the rollback plan is to pin v2.3.9 in every region.")],
    },
  ],
};

export const storyApprovalRequest = (
  overrides: Partial<ToolApprovalRequestedOutput> = {},
): ToolApprovalRequestedOutput => ({
  status: "approval-requested",
  approvalId: "approval-story",
  expiresAt: Date.now() + 14 * MINUTE_MS + 20_000,
  appName: "Acme Deploys",
  appId: STORY_APP_ID,
  toolTitle: "Promote to production",
  summary: "Promotes web v2.4.0 from the 25% canary to every production region.",
  arguments: [
    { label: "environment", value: "production" },
    { label: "percent", value: "100" },
  ],
  destructive: false,
  ...overrides,
});

export const STORY_MANY_ARGUMENTS: ToolApprovalRequestedOutput["arguments"] = [
  { label: "team", value: "ENG" },
  { label: "title", value: "Checkout drops the discount code after a Safari refresh" },
  {
    label: "description",
    value: [
      "Steps to reproduce:",
      "1. Add any item and apply SPRING25.",
      "2. Refresh the page in Safari 18.",
      "3. The total goes back to full price, but the code still shows as applied.",
      "",
      "Seen by three customers this week. Chrome and Firefox keep the discount.",
    ].join("\n"),
  },
  { label: "priority", value: "2" },
  { label: "assignee", value: "maya@acme.dev" },
  { label: "labels", value: '["bug","checkout","safari"]' },
  {
    label: "metadata",
    value: JSON.stringify({
      source: "support",
      tickets: ["T-4812", "T-4815", "T-4820"],
      browsers: { safari: "18.1", ios: "18.1" },
      reproducedBy: ["maya@acme.dev", "sam@acme.dev"],
      notes: "Happens only when the cart was created before the refresh.",
    }),
  },
  { label: "estimate", value: "3" },
  { label: "cycle", value: "Cycle 42" },
  { label: "project", value: "Checkout reliability" },
  { label: "dueDate", value: "2026-10-16" },
  { label: "subscribers", value: '["sam@acme.dev","lee@acme.dev","noor@acme.dev"]' },
];

export const STORY_INSERTED: Extract<IntegrationInsertOutput, { status: "inserted" }> = {
  status: "inserted",
  block: {
    blockId: "block-story",
    appId: STORY_APP_ID,
    blockType: "go-no-go",
    title: "Go/no-go",
    summary: "Promote web v2.4.0 to production?",
  },
  revision: 1,
  circleId: "circle-story",
  tree: STORY_DEPLOY_TREE,
  text: "Promote web v2.4.0 to production?",
};

export const STORY_ACTION_DONE: IntegrationActionOutput = {
  status: "completed",
  blockId: "block-story",
  notice: { tone: "success", text: "web v2.4.0 is rolling out to every region." },
  openUrl: "https://deploys.example.com/acme/web/dpl_42",
};

export const STORY_ACTION_FAILED: IntegrationActionOutput = {
  status: "failed",
  blockId: "block-story",
  reason: "ambiguous",
  offered: [
    { environment: "production", percent: 25 },
    { environment: "production", percent: 100 },
  ],
};

const INSERT_TYPE = "tool-integration_insert_deploys_go-no-go";

export const ACTION_TYPE = "tool-integration_action_deploys_go-no-go_promote";

export const MCP_TYPE = "tool-mcp_linear__create_issue";

export const storyPart = (fields: Partial<IntegrationToolPart>): IntegrationToolPart => ({
  type: INSERT_TYPE,
  toolCallId: "call-story",
  state: "input-available",
  ...fields,
});

export const STORY_VIEWER_ID = "member-story";

export const storyInputRequest = (
  overrides: Partial<McpInputRequestedOutput> = {},
): McpInputRequestedOutput => ({
  status: "input-requested",
  requestId: "input-story",
  connectorId: STORY_CONNECTOR_ID,
  connectorName: "Linear",
  toolTitle: "create_issue",
  memberId: STORY_VIEWER_ID,
  requests: [
    {
      key: "details",
      method: "elicitation/create",
      mode: "form",
      message: "Which project should the issue go in, and how urgent is it?",
      requestedSchema: {
        type: "object",
        properties: {
          project: {
            type: "string",
            title: "Project",
            oneOf: [
              { const: "web", title: "Web app" },
              { const: "api", title: "Public API" },
            ],
          },
          title: { type: "string", title: "Issue title", maxLength: 120 },
          urgent: { type: "boolean", title: "Urgent", description: "Pages the on-call engineer." },
        },
        required: ["project", "title"],
      },
    },
  ],
  expiresAt: Date.now() + 14 * MINUTE_MS + 20_000,
  ...overrides,
});
