// i18n-ignore-file: story fixture content standing in for agent-authored run data
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export type RunStoryState =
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

export const RUN_STORY_REQUESTER_NAME = "Maya Okafor";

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
  parts: unknown[];
  now: number;
  finished?: boolean;
}

const message = ({ parts, now, finished = true }: StoryMessageOptions) => ({
  message: {
    id: "agentreplyrunstorymessage",
    role: "assistant",
    parts,
    metadata: {
      timing: {
        startedAt: now - RUN_DURATION_MS,
        finishedAt: finished ? now : undefined,
        steps: [],
      },
    },
  },
});

const outcomePart = (summary: string) => ({
  type: "tool-TaskComplete",
  toolCallId: "agentreplyrunstorycomplete",
  state: "output-available",
  input: { summary },
  output: {},
});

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
  createdAt: now - RUN_DURATION_MS,
  modelId: "claude-opus-5-5",
  modelProvider: "AnthropicClaudeCode",
  reasoningEffort: null,
  messageCount: 2,
  ongoingStreamId: null,
  generationRequestedAt: null,
  hasError: false,
  assistantMessages: [message({ parts: [outcomePart(RUN_STORY_OUTCOME)], now })],
  ...overrides,
});

const runRow = (state: RunStoryState, now: number) => {
  switch (state) {
    case "loading":
    case "error":
    case "unavailable":
      return undefined;
    case "queued":
      return row(now, { generationRequestedAt: now, assistantMessages: [] });
    case "running":
      return row(now, {
        ongoingStreamId: "agentreplyrunstorystream",
        assistantMessages: [
          message({
            parts: [
              {
                type: "tool-ReportProgress",
                toolCallId: "agentreplyrunstoryprogress",
                state: "input-available",
                input: { update: RUN_STORY_PROGRESS },
              },
            ],
            now,
            finished: false,
          }),
        ],
      });
    case "awaiting":
      return row(now, {
        assistantMessages: [
          message({
            parts: [
              {
                type: "tool-multiChoice",
                toolCallId: "agentreplyrunstoryquestion",
                state: "input-available",
                input: { questions: [{ title: RUN_STORY_QUESTION, options: [] }] },
              },
            ],
            now,
          }),
        ],
      });
    case "settled":
      return row(now, {});
    case "failed":
      return row(now, { hasError: true, assistantMessages: [message({ parts: [], now })] });
    case "longTitle":
      return row(now, { title: `Execute: ${RUN_STORY_LONG_TITLE}` });
    case "longOutcome":
      return row(now, {
        assistantMessages: [message({ parts: [outcomePart(RUN_STORY_LONG_OUTCOME)], now })],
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

interface RunStoryViewOptions {
  state: RunStoryState;
  now: number;
}

export const runStoryView = ({ state, now }: RunStoryViewOptions) => ({
  current: runRow(state, now),
  details: runDetails(state),
});
