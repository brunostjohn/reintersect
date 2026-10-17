// i18n-ignore-file: story fixture content standing in for agent-authored run data
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { ConversationType } from "@reintersect/database/browser";
import type { ConversationTurnState } from "@reintersect/zero/helpers";
import type { RunWaitingStoryState } from "./runWaitingStoryFixtures";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import { runWaitingStoryFields } from "./runWaitingStoryFixtures";

export type RunStoryState =
  | RunWaitingStoryState
  | "loading"
  | "error"
  | "unavailable"
  | "queued"
  | "running"
  | "awaiting"
  | "settled"
  | "failed"
  | "longTitle"
  | "longOutcome"
  | "postUnavailable";

export const RUN_STORY_ID = "agentreplyrunstory";

export const RUN_STORY_POST_ID = "agentreplyrunstorypost";

export const RUN_STORY_TEAM_ID = "agentreplyrunstoryteam";

export const RUN_STORY_DIRECT_MESSAGE_ID = "agentreplyrunstorydirectmessage";

export const RUN_STORY_REQUESTER_NAME = "Maya Okafor";

export const RUN_STORY_PARTNER_NAME = "Theo Lindqvist";

export type RunStoryOrigin = "post" | "direct";

export type RunStoryAsker = "viewer" | "partner";

export const RUN_STORY_TITLE = "Draft incident timeline";

export const RUN_STORY_LONG_TITLE =
  "Draft the incident timeline for Friday’s Zero sync outage, file the follow-up tasks in Linear and link the recovery runbook from the conversation";

export const RUN_STORY_PROGRESS = "Reading the conversation…";

export const RUN_STORY_QUESTION = "Which Linear team should own the follow-up?";

export const RUN_STORY_OUTCOME = "Drafted the timeline and filed INC-42 in Linear.";

export const RUN_STORY_LONG_OUTCOME =
  "Drafted the incident timeline from the conversation, filed INC-42 in Linear for the replication-lag alarm, assigned the rollback plan to Theo, linked the recovery runbook, and noted that the EU freeze window still needs an owner before Friday’s rollout can go ahead as planned.";

const RUN_DURATION_MS = 41_000;

interface StoryMessageOptions {
  summary: Partial<TranscriptSummary>;
  now: number;
  finished?: boolean;
}

const message = ({ summary, now, finished = true }: StoryMessageOptions) => ({
  message: {
    id: "agentreplyrunstorymessage",
    role: "assistant",
    parts: [],
    metadata: {
      timing: {
        startedAt: now - RUN_DURATION_MS,
        finishedAt: finished ? now : undefined,
        steps: [],
      },
    },
  },
  transcriptSummary: {
    partCount: 2,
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
    ...summary,
  } satisfies TranscriptSummary,
});

const outcome = (sentence: string) => ({
  outcome: { anchor: 1, kind: "complete" as const, sentence },
});

const turn = (fields: Partial<ConversationTurnState>) =>
  turnStateFixture({ id: RUN_STORY_ID, messageCount: 2, ...fields });

const row = (now: number, overrides: Record<string, unknown>) => ({
  id: RUN_STORY_ID,
  title: `Execute: ${RUN_STORY_TITLE}`,
  memberId: "member-story",
  member: {
    id: "member-story",
    user: {
      id: "user-story",
      name: RUN_STORY_REQUESTER_NAME,
      firstName: "Maya",
      lastName: "Okafor",
      image: null,
    },
  },
  mutes: undefined,
  initiatedFromPostId: RUN_STORY_POST_ID,
  initiatedFromPost: { id: RUN_STORY_POST_ID, teamId: RUN_STORY_TEAM_ID },
  initiatedFromDirectMessageId: null,
  createdAt: now - RUN_DURATION_MS,
  modelId: "claude-opus-5-5",
  modelProvider: "AnthropicClaudeCode",
  reasoningEffort: null,
  ...turn({}),
  toolApprovals: [],
  assistantMessages: [message({ summary: outcome(RUN_STORY_OUTCOME), now })],
  ...overrides,
});

const runRow = (state: RunStoryState, now: number) => {
  switch (state) {
    case "loading":
    case "error":
    case "unavailable":
      return undefined;
    case "queued":
      return row(now, { ...turn({ generationRequestedAt: now }), assistantMessages: [] });
    case "running":
      return row(now, {
        ...turn({ ongoingStreamId: "agentreplyrunstorystream" }),
        assistantMessages: [
          message({
            summary: { latestProgress: { anchor: 1, update: RUN_STORY_PROGRESS } },
            now,
            finished: false,
          }),
        ],
      });
    case "awaiting":
      return row(now, {
        assistantMessages: [
          message({
            summary: {
              pendingClientTools: [
                {
                  toolCallId: "agentreplyrunstoryquestion",
                  type: "tool-multiChoice",
                  input: { questions: [{ title: RUN_STORY_QUESTION, replies: [] }] },
                },
              ],
            },
            now,
          }),
        ],
      });
    case "waitingApproval":
    case "waitingInput":
    case "waitingConnection":
    case "notWaiting":
      return row(now, runWaitingStoryFields({ id: RUN_STORY_ID, state, now }));
    case "settled":
      return row(now, {});
    case "failed":
      return row(now, {
        ...turn({ hasError: true }),
        assistantMessages: [message({ summary: {}, now })],
      });
    case "longTitle":
      return row(now, { title: `Execute: ${RUN_STORY_LONG_TITLE}` });
    case "longOutcome":
      return row(now, {
        assistantMessages: [message({ summary: outcome(RUN_STORY_LONG_OUTCOME), now })],
      });
    case "postUnavailable":
      return row(now, { initiatedFromPost: undefined });
  }
};

const runDetails = (state: RunStoryState) => {
  switch (state) {
    case "loading":
      return UNKNOWN;
    case "error":
      return ERRORED;
    default:
      return COMPLETE;
  }
};

const agentFields = (agent: ConversationType) =>
  agent === "codex"
    ? { conversationType: agent, modelId: "gpt-5.6-sol", modelProvider: "OpenAICodex" }
    : { conversationType: agent };

const DIRECT_ORIGIN = {
  initiatedFromPostId: null,
  initiatedFromPost: undefined,
  initiatedFromDirectMessageId: RUN_STORY_DIRECT_MESSAGE_ID,
};

const PARTNER_ASKED = {
  memberId: "member-partner",
  member: {
    id: "member-partner",
    user: {
      id: "user-partner",
      name: RUN_STORY_PARTNER_NAME,
      firstName: "Theo",
      lastName: "Lindqvist",
      image: null,
    },
  },
};

interface RunStoryViewOptions {
  state: RunStoryState;
  now: number;
  agent?: ConversationType;
  origin?: RunStoryOrigin;
  asker?: RunStoryAsker;
}

export const runStoryView = ({
  state,
  now,
  agent = "reintersect",
  origin = "post",
  asker = "viewer",
}: RunStoryViewOptions) => {
  const run = runRow(state, now);

  return {
    current:
      run === undefined
        ? undefined
        : {
            ...run,
            ...agentFields(agent),
            ...(origin === "direct" ? DIRECT_ORIGIN : {}),
            ...(asker === "partner" ? PARTNER_ASKED : {}),
          },
    details: runDetails(state),
  };
};
