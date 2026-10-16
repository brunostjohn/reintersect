// i18n-ignore-file: sample monitor and subagent descriptions and reply text for stories
import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { LivePart, LiveSegmentRow } from "$lib/components/agents/live";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";

export type WaitingScenario =
  | "none"
  | "monitor"
  | "foreground"
  | "several"
  | "subagent"
  | "streaming";

type HolderFields = Partial<ConversationTask> &
  Pick<ConversationTask, "id" | "kind" | "description">;

const MINUTE_MS = 60_000;

const NOW = Date.now();

const holder = (messageId: string, fields: HolderFields) =>
  conversationTask({
    assistantMessageId: messageId,
    toolCallId: `toolu_${fields.id}`,
    updatedAt: NOW,
    ...fields,
  });

export const waitingHolders = (messageId: string) => {
  const checks = holder(messageId, {
    id: "pr-checks",
    kind: "Monitor",
    description: "PR 1948 CI checks",
    activity: "lint: pass, test: pending",
    startedAt: NOW - 4 * MINUTE_MS,
  });
  const deploy = holder(messageId, {
    id: "staging-deploy",
    kind: "Monitor",
    description: "Staging deploy logs",
    startedAt: NOW - 3 * MINUTE_MS,
  });
  const review = holder(messageId, {
    id: "push-review",
    kind: "Subagent",
    description: "Review the push path for token leaks",
    startedAt: NOW - 2 * MINUTE_MS,
  });
  const unnamed = holder(messageId, {
    id: "unnamed",
    kind: "Monitor",
    description: "",
    startedAt: NOW - MINUTE_MS,
  });
  const long = holder(messageId, {
    id: "long",
    kind: "Monitor",
    description:
      "Every check on PR 1948 plus the preview deploy, the e2e shard results and the bundle size report",
    startedAt: NOW - MINUTE_MS,
  });

  return {
    monitor: [checks],
    several: [checks, deploy, review],
    subagent: [review],
    unnamed: [unnamed],
    long: [long, deploy],
  };
};

export const scenarioTasks = (scenario: WaitingScenario, messageId: string) => {
  const holders = waitingHolders(messageId);
  const tasks: Readonly<Record<WaitingScenario, ReadonlyArray<ConversationTask>>> = {
    none: [],
    monitor: holders.monitor,
    foreground: holders.monitor,
    several: holders.several,
    subagent: holders.subagent,
    streaming: holders.monitor,
  };

  return tasks[scenario];
};

const STREAMING_TEXT = {
  type: "text",
  text: "CI is still running, so I'll check the flaky shard",
  state: "streaming",
} as unknown as LivePart;

export const scenarioTailRows = (
  scenario: WaitingScenario,
  messageId: string,
): ReadonlyArray<LiveSegmentRow> =>
  scenario === "streaming" || scenario === "foreground"
    ? [
        {
          id: "live-text",
          parentId: "turn-story",
          sortPath: "01JAAAAAAAAAAAAAAAAAAAAAAA01JZZZZZZZZZZZZZZZZZZZZZZY",
          assistantSegmentId: "live-text",
          key: "live-text",
          live: true,
          assistantSegment: {
            id: "live-text",
            conversationId: "conversation-story",
            assistantMessageId: messageId,
            anchor: 3,
            kind: scenario === "foreground" ? "chain" : "text",
            complete: false,
            firstStepIndex: 1,
            lastStepIndex: 1,
            part: scenario === "foreground" ? null : STREAMING_TEXT,
            summary: null,
          },
        },
      ]
    : [];
