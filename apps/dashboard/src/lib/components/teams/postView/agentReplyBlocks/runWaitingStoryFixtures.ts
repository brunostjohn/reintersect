// i18n-ignore-file: story fixture content standing in for agent-authored run data
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import { COMPLETE } from "$lib/components/agents/storyZero";
import { turnStateFixture } from "$lib/story/turnStateFixtures";

export type RunWaitingStoryState =
  | "waitingApproval"
  | "waitingInput"
  | "waitingConnection"
  | "notWaiting";

const RUN_WAITING_STORY_STATES: ReadonlyArray<string> = [
  "waitingApproval",
  "waitingInput",
  "waitingConnection",
  "notWaiting",
];

const TOOL_TITLE = "Create issue";

const CONNECTOR_NAME = "Linear";

const PROGRESS = "Filing the follow-up in Linear…";

const STREAM_ID = "agentreplyrunstorystream";

const EXECUTE_CALL_ID = "agentreplyrunstoryexecute";

const APPROVAL_ID = "agentreplyrunstoryapproval";

const CONNECTOR_ID = "agentreplyrunstoryconnector";

const TOOL_SLUG = "mcp_linear__create_issue";

const REQUESTER_MEMBER_ID = "member-story";

const WAIT_WINDOW_MS = 10 * 60_000;

const STARTED_AGO_MS = 41_000;

const MESSAGE_COUNT = 2;

const APPROVAL_SUMMARY = {
  appName: CONNECTOR_NAME,
  connectorId: CONNECTOR_ID,
  toolTitle: TOOL_TITLE,
  summary: "Creates the follow-up issue for the replication-lag alarm.",
  arguments: [
    { label: "Title", value: "Replication lag alarm" },
    { label: "Team", value: "Platform" },
  ],
  destructive: false,
};

const SUMMARY: TranscriptSummary = {
  partCount: 1,
  stepCount: 1,
  lastSegment: null,
  chainCount: 1,
  pendingClientTools: [],
  outcome: null,
  latestProgress: null,
  latestActivity: null,
  citations: [],
  inlineAttachmentIds: [],
  fileChangeFingerprints: [],
  facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
  lastText: null,
};

const executePart = (result: Record<string, unknown>) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId: EXECUTE_CALL_ID,
  state: "output-available",
  preliminary: true,
  input: {
    tools: [{ tool_slug: TOOL_SLUG, arguments: { title: "Replication lag alarm" } }],
  },
  output: {
    successful: true,
    data: {
      results: [
        {
          index: 0,
          tool_slug: TOOL_SLUG,
          source: "mcp",
          toolkit: "linear",
          toolkitName: CONNECTOR_NAME,
          connector: { id: CONNECTOR_ID, name: CONNECTOR_NAME },
          ...result,
        },
      ],
    },
  },
});

const approval = (now: number) => ({
  approvalId: APPROVAL_ID,
  expiresAt: new Date(now + WAIT_WINDOW_MS).toISOString(),
  summary: APPROVAL_SUMMARY,
});

const progressPart = {
  type: "tool-ReportProgress",
  toolCallId: "agentreplyrunstoryprogress",
  state: "output-available",
  input: { update: PROGRESS },
  output: {},
};

const partsFor = (state: RunWaitingStoryState, now: number) => {
  switch (state) {
    case "waitingApproval":
      return [executePart({ status: "approval-requested", approval: approval(now) })];
    case "waitingInput":
      return [
        executePart({
          status: "input-requested",
          input: {
            status: "input-requested",
            requestId: "agentreplyrunstoryinput",
            connectorId: CONNECTOR_ID,
            connectorName: CONNECTOR_NAME,
            toolTitle: TOOL_TITLE,
            memberId: REQUESTER_MEMBER_ID,
            requests: [
              {
                key: "team",
                method: "elicitation/create",
                mode: "form",
                message: "Which team should own the issue?",
              },
            ],
            expiresAt: now + WAIT_WINDOW_MS,
          },
        }),
      ];
    case "waitingConnection":
      return [
        executePart({ status: "connection-required", connection: { connectorId: CONNECTOR_ID } }),
      ];
    case "notWaiting":
      return [executePart({ status: "running", approval: approval(now) }), progressPart];
  }
};

const pendingApproval = (now: number) => ({
  id: APPROVAL_ID,
  toolCallId: EXECUTE_CALL_ID,
  itemIndex: 0,
  memberId: REQUESTER_MEMBER_ID,
  connectorId: CONNECTOR_ID,
  toolName: TOOL_SLUG,
  status: "Pending",
  expiresAt: now + WAIT_WINDOW_MS,
  createdAt: now - 5000,
});

export const isRunWaitingStoryState = (state: string): state is RunWaitingStoryState =>
  RUN_WAITING_STORY_STATES.includes(state);

interface RunWaitingStoryFieldsOptions {
  readonly id: string;
  readonly state: RunWaitingStoryState;
  readonly now: number;
}

export const runWaitingStoryFields = ({ id, state, now }: RunWaitingStoryFieldsOptions) => ({
  ...turnStateFixture({ id, messageCount: MESSAGE_COUNT, ongoingStreamId: STREAM_ID }),
  toolApprovals: state === "waitingApproval" ? [pendingApproval(now)] : [],
  assistantMessages: [
    {
      message: {
        id: "agentreplyrunstorymessage",
        role: "assistant",
        parts: partsFor(state, now),
        metadata: { timing: { startedAt: now - STARTED_AGO_MS, steps: [] } },
      },
      transcriptSummary: SUMMARY,
    },
  ],
});

export const RUN_WAITING_STORY_CONNECTIONS_VIEW = { current: [], details: COMPLETE };
