import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
import type { TryAppPreviewBlock } from "@reintersect/database/agentTranscript";
import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { BlockUiDocument, BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type {
  AppBuilderToolPart,
  AppPreviewReady,
  AppPublishProposal,
  AppTryAnswer,
  PublishRequestSummary,
} from "./types";

const MINUTE_MS = 60_000;

export const STORY_APP_ID = "app-standup-poll";

export const STORY_REQUEST_ID = "request-standup-poll";

export const STORY_CONVERSATION_ID = "conversation-story";

export const STORY_TRY_BLOCK_ID = "block-standup-poll";

export const STORY_PREVIEW: AppPreviewReady = {
  status: "ready",
  appId: STORY_APP_ID,
  appName: "Standup Poll",
  versionId: "version-standup-poll-3",
  versionNumber: 3,
  playgroundUrl: "https://app.reintersect.com/dev/app-standup-poll?version=version-standup-poll-3",
  environmentUrl:
    "https://app.reintersect.com/settings/developer/apps/app-standup-poll/environment",
};

export const STORY_PROPOSAL: AppPublishProposal = {
  status: "proposed",
  requestId: STORY_REQUEST_ID,
  appId: STORY_APP_ID,
  appName: "Standup Poll",
  versionId: "version-standup-poll-3",
  versionNumber: 3,
  reviewUrl: "https://app.reintersect.com/apps/install?publish=request-standup-poll",
  reviewer: "admins",
  firstPublish: true,
  accessChanges: ["scopes", "egress_hosts", "events"],
};

export const storyRequest = (
  fields: Partial<PublishRequestSummary> = {},
): PublishRequestSummary => ({
  status: "pending",
  canDecide: false,
  iconAssetId: null,
  decidedBy: null,
  ...fields,
});

export const storyPart = (fields: Partial<AppBuilderToolPart> = {}): AppBuilderToolPart => ({
  type: "tool-ShowAppPreview",
  toolCallId: "call-app-builder",
  state: "input-available",
  input: { appId: STORY_APP_ID, versionId: "version-standup-poll-3" },
  ...fields,
});

const text = (value: string): BlockUiNode => ({ type: "text", text: value });

const line = (value: string, attrs?: Readonly<Record<string, unknown>>): BlockUiNode => ({
  type: "uiText",
  ...(attrs === undefined ? {} : { attrs }),
  content: [text(value)],
});

export const STORY_TRY_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Three questions for the team, answers close at 10am." },
  content: [
    {
      type: "uiHeader",
      content: [{ type: "uiHeaderTitle", content: [text("Thursday standup")] }],
    },
    line("What did you ship yesterday?"),
    line("What are you on today?"),
    line("Anything blocking you?"),
    line("Answers close at 10am.", { muted: true }),
  ],
};

export const STORY_TRY_ATTRS: IntegrationBlockAttrs = {
  blockId: STORY_TRY_BLOCK_ID,
  appId: STORY_APP_ID,
  blockType: "standup",
  title: "Thursday standup",
  summary: STORY_TRY_TREE.attrs.summary,
};

export const STORY_TRY_BLOCK: TryAppPreviewBlock = {
  ...STORY_TRY_ATTRS,
  text: "Thursday standup: three questions for the team, answers close at 10am.",
};

export const STORY_TRY_ANSWER: AppTryAnswer = {
  status: "answered",
  appId: STORY_APP_ID,
  appName: "Standup Poll",
  versionId: "version-standup-poll-3",
  versionNumber: 3,
  run: { kind: "command", name: "standup" },
  visibility: "public",
  text: "Posted a standup block for the team.",
  block: STORY_TRY_BLOCK,
  updates: [],
  findings: [],
};

export const STORY_TRY_APPROVAL: ToolApprovalRequestedOutput = {
  status: "approval-requested",
  approvalId: "approval-try-standup",
  expiresAt: Date.now() + 14 * MINUTE_MS,
  appName: "Standup Poll",
  appId: STORY_APP_ID,
  toolTitle: "/standup",
  summary:
    "Runs /standup on preview v3 of Standup Poll. It may change things in your connected tools.",
  arguments: [{ label: "channel", value: "#eng-standup" }],
  destructive: false,
};

export const storyTryPart = (fields: Partial<AppBuilderToolPart> = {}): AppBuilderToolPart =>
  storyPart({
    type: "tool-TryAppPreview",
    input: {
      appId: STORY_APP_ID,
      versionId: "version-standup-poll-3",
      run: { kind: "command", command: "standup" },
      changesConnectedTools: false,
    },
    ...fields,
  });
