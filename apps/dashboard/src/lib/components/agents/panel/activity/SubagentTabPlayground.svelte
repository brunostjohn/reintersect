<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import type { FakeChunkScript } from "./fakeTaskChunkTransport";
  import type { TaskPartChunk } from "./types.ts";
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import {
    conversationTask,
    FIXTURE_CONVERSATION_ID,
  } from "$lib/components/agents/activity/taskFixtures";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    LONG_SUBAGENT_TRANSCRIPT,
    STORY_TASK_IDS,
    SUBAGENT_TRANSCRIPT,
    UNFINISHED_SUBAGENT_TRANSCRIPT,
  } from "./activityStoryFixtures";
  import { fakeActivityTransports } from "./fakeTaskChunkTransport";
  import SubagentTab from "./SubagentTab.svelte";

  type Scenario =
    | "running"
    | "completed"
    | "failed"
    | "frozen"
    | "lost"
    | "missing"
    | "long"
    | "loading"
    | "loadFailed"
    | "empty";

  interface Props {
    scenario?: Scenario;
    phone?: boolean;
  }

  const { scenario = "running", phone = false }: Props = $props();

  const MINUTE_MS = 60_000;
  const NOW = Date.now();
  const TASK_ID = STORY_TASK_IDS.auditSubagent;
  const DESCRIPTION = "Audit the billing webhook retries";

  const TASK_FIELDS: Readonly<Record<Scenario, Partial<ConversationTask>>> = {
    running: { state: "Running", activity: "Reading src/billing/webhooks.ts" },
    long: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    completed: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    failed: {
      state: "Failed",
      finishedAt: NOW - 3 * MINUTE_MS,
      summary: "The provider rate limited the subagent. Try again in a few minutes.",
    },
    frozen: {
      state: "Cancelled",
      finishedAt: NOW - 4 * MINUTE_MS,
      summary: "Stopped when the turn ended",
    },
    lost: { state: "Lost", updatedAt: NOW - 6 * MINUTE_MS },
    missing: { state: "Completed" },
    loading: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    loadFailed: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    empty: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
  };

  const PARTS: Readonly<Record<Scenario, FakeChunkScript<TaskPartChunk>>> = {
    running: { kind: "chunks", chunks: SUBAGENT_TRANSCRIPT, everyMs: 1500 },
    long: { kind: "chunks", chunks: LONG_SUBAGENT_TRANSCRIPT },
    completed: { kind: "chunks", chunks: SUBAGENT_TRANSCRIPT },
    failed: { kind: "chunks", chunks: SUBAGENT_TRANSCRIPT.slice(0, 2) },
    frozen: { kind: "chunks", chunks: UNFINISHED_SUBAGENT_TRANSCRIPT },
    lost: { kind: "chunks", chunks: SUBAGENT_TRANSCRIPT.slice(0, 3) },
    missing: { kind: "missing" },
    loading: { kind: "pending" },
    loadFailed: { kind: "failed" },
    empty: { kind: "chunks", chunks: [] },
  };

  const initial = untrack(() => scenario);
  const task = conversationTask({
    id: TASK_ID,
    kind: "Subagent",
    toolCallId: "toolu_audit",
    description: DESCRIPTION,
    startedAt: NOW - 7 * MINUTE_MS,
    updatedAt: NOW - 2000,
    ...TASK_FIELDS[initial],
  });
  const tasks = initial === "missing" ? [] : [task];
  const transports = fakeActivityTransports({ parts: { [TASK_ID]: PARTS[initial] } });

  setIsPhoneContext();
  setStoryZero((queryName) =>
    queryName === "ai.conversationTasks"
      ? { current: tasks, details: COMPLETE }
      : { current: undefined, details: UNKNOWN },
  );
  provideConversationActivity(() => ({ conversationId: FIXTURE_CONVERSATION_ID, turnLive: true }));
</script>

<Tooltip.Provider>
  <div
    class={cn(
      "bg-background text-foreground relative border-l border-border/70",
      phone ? "h-[720px] w-[390px]" : "h-[640px] w-[460px]",
    )}
  >
    <SubagentTab
      tab={{ title: DESCRIPTION, targetId: TASK_ID }}
      conversationId={FIXTURE_CONVERSATION_ID}
      conversationType="claudeCode"
      active
      {transports}
    />
  </div>
</Tooltip.Provider>
