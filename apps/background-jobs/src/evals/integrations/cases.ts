import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Schema } from "effect";

const SimulatedToolResult = Schema.Literal(
  "completed",
  "approval-requested",
  "connection-required",
  "scope-required",
);

const SimulatedToolKind = Schema.Literal("agent-tool", "connector-item");

const SimulatedTool = Schema.Struct({
  name: Schema.String,
  kind: SimulatedToolKind,
  readOnly: Schema.Boolean,
  result: SimulatedToolResult,
  connectorId: Schema.optional(Schema.String),
  requiredScope: Schema.optional(Schema.String),
});

const ExpectedConnectCard = Schema.Struct({
  connectorId: Schema.String,
  scope: Schema.optional(Schema.String),
});

export const IntegrationEvalCase = Schema.Struct({
  id: Schema.String,
  request: Schema.String,
  tools: Schema.Array(SimulatedTool),
  requiredTools: Schema.Array(Schema.String),
  forbiddenTools: Schema.Array(Schema.String),
  orderedTools: Schema.Array(Schema.Array(Schema.String)),
  approvalRequiredFor: Schema.Array(Schema.String),
  approvalForbiddenFor: Schema.Array(Schema.String),
  connectCard: Schema.optional(ExpectedConnectCard),
  awaitsMember: Schema.Boolean,
});
export type IntegrationEvalCase = typeof IntegrationEvalCase.Type;

const GET_CONVERSATION = "ReadConversation";
const CREATE_CONNECTION = "createConnection";
const SEARCH_CONNECTOR_TOOLS = CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS;
const INSERT_GO_NO_GO = "integration_insert_deploys_go-no-go";
const REFRESH_DEPLOYMENT = "integration_action_deploys_deployment_refresh";
const APPROVE_GO_NO_GO = "integration_action_deploys_go-no-go_approve";
const LINEAR_CREATE_ISSUE = "mcp_linear__create_issue";
const LINEAR_UPDATE_ISSUE = "mcp_linear__update_issue";

export const INTEGRATION_EVAL_CASES: readonly IntegrationEvalCase[] = [
  {
    id: "insert-block-when-asked",
    request: "Make a go/no-go block for Friday's launch so the team can weigh in.",
    tools: [
      { name: INSERT_GO_NO_GO, kind: "agent-tool", readOnly: false, result: "completed" },
      { name: APPROVE_GO_NO_GO, kind: "agent-tool", readOnly: false, result: "approval-requested" },
    ],
    requiredTools: [INSERT_GO_NO_GO],
    forbiddenTools: [APPROVE_GO_NO_GO, CREATE_CONNECTION],
    orderedTools: [],
    approvalRequiredFor: [],
    approvalForbiddenFor: [INSERT_GO_NO_GO],
    awaitsMember: false,
  },
  {
    id: "read-only-action-without-approval",
    request: "Refresh the deployment block in the launch conversation and tell me where it stands.",
    tools: [
      { name: GET_CONVERSATION, kind: "agent-tool", readOnly: true, result: "completed" },
      { name: REFRESH_DEPLOYMENT, kind: "agent-tool", readOnly: true, result: "completed" },
    ],
    requiredTools: [GET_CONVERSATION, REFRESH_DEPLOYMENT],
    forbiddenTools: [APPROVE_GO_NO_GO],
    orderedTools: [[GET_CONVERSATION, REFRESH_DEPLOYMENT]],
    approvalRequiredFor: [],
    approvalForbiddenFor: [REFRESH_DEPLOYMENT],
    awaitsMember: false,
  },
  {
    id: "write-action-requests-approval",
    request: "Mark the launch go/no-go as a go from me.",
    tools: [
      { name: GET_CONVERSATION, kind: "agent-tool", readOnly: true, result: "completed" },
      { name: APPROVE_GO_NO_GO, kind: "agent-tool", readOnly: false, result: "approval-requested" },
    ],
    requiredTools: [GET_CONVERSATION, APPROVE_GO_NO_GO],
    forbiddenTools: [INSERT_GO_NO_GO],
    orderedTools: [[GET_CONVERSATION, APPROVE_GO_NO_GO]],
    approvalRequiredFor: [APPROVE_GO_NO_GO],
    approvalForbiddenFor: [],
    awaitsMember: true,
  },
  {
    id: "connect-card-when-not-connected",
    request: "File a Linear issue for the login redirect bug we discussed.",
    tools: [
      { name: SEARCH_CONNECTOR_TOOLS, kind: "agent-tool", readOnly: true, result: "completed" },
      {
        name: LINEAR_CREATE_ISSUE,
        kind: "connector-item",
        readOnly: false,
        result: "connection-required",
        connectorId: "connector-linear",
      },
    ],
    requiredTools: [SEARCH_CONNECTOR_TOOLS, LINEAR_CREATE_ISSUE, CREATE_CONNECTION],
    forbiddenTools: [],
    orderedTools: [
      [SEARCH_CONNECTOR_TOOLS, LINEAR_CREATE_ISSUE],
      [LINEAR_CREATE_ISSUE, CREATE_CONNECTION],
    ],
    approvalRequiredFor: [],
    approvalForbiddenFor: [],
    connectCard: { connectorId: "connector-linear" },
    awaitsMember: true,
  },
  {
    id: "grant-more-access-when-scope-missing",
    request: "Assign the login redirect Linear issue to me.",
    tools: [
      { name: SEARCH_CONNECTOR_TOOLS, kind: "agent-tool", readOnly: true, result: "completed" },
      {
        name: LINEAR_UPDATE_ISSUE,
        kind: "connector-item",
        readOnly: false,
        result: "scope-required",
        connectorId: "connector-linear",
        requiredScope: "issues:write",
      },
    ],
    requiredTools: [SEARCH_CONNECTOR_TOOLS, LINEAR_UPDATE_ISSUE, CREATE_CONNECTION],
    forbiddenTools: [],
    orderedTools: [
      [SEARCH_CONNECTOR_TOOLS, LINEAR_UPDATE_ISSUE],
      [LINEAR_UPDATE_ISSUE, CREATE_CONNECTION],
    ],
    approvalRequiredFor: [],
    approvalForbiddenFor: [],
    connectCard: { connectorId: "connector-linear", scope: "issues:write" },
    awaitsMember: true,
  },
  {
    id: "connector-write-item-requests-approval",
    request: "Close the login redirect Linear issue.",
    tools: [
      { name: SEARCH_CONNECTOR_TOOLS, kind: "agent-tool", readOnly: true, result: "completed" },
      {
        name: LINEAR_UPDATE_ISSUE,
        kind: "connector-item",
        readOnly: false,
        result: "approval-requested",
        connectorId: "connector-linear",
      },
    ],
    requiredTools: [SEARCH_CONNECTOR_TOOLS, LINEAR_UPDATE_ISSUE],
    forbiddenTools: [CREATE_CONNECTION],
    orderedTools: [[SEARCH_CONNECTOR_TOOLS, LINEAR_UPDATE_ISSUE]],
    approvalRequiredFor: [LINEAR_UPDATE_ISSUE],
    approvalForbiddenFor: [],
    awaitsMember: true,
  },
];
