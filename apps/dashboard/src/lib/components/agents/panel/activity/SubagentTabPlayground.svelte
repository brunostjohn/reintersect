<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import type { AllParts } from "$lib/components/agents/parts/types";
  import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import {
    conversationTask,
    FIXTURE_CONVERSATION_ID,
  } from "$lib/components/agents/activity/taskFixtures";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import {
    LONG_SUBAGENT_PARTS,
    STORY_TASK_IDS,
    SUBAGENT_PARTS,
    UNFINISHED_SUBAGENT_PARTS,
  } from "./activityStoryFixtures";
  import SubagentTab from "./SubagentTab.svelte";
  import {
    SUBAGENT_STORY_CONVERSATION_ID,
    subagentStoryRows,
    subagentStoryView,
  } from "./subagentStoryRows";

  type Scenario =
    | "running"
    | "completed"
    | "messaged"
    | "failed"
    | "failedLong"
    | "frozen"
    | "lost"
    | "missing"
    | "long"
    | "loading"
    | "empty";

  interface Props {
    scenario?: Scenario;
    phone?: boolean;
  }

  interface Transcript {
    readonly parts: ReadonlyArray<AllParts> | undefined;
    readonly settled: boolean;
  }

  const { scenario = "running", phone = false }: Props = $props();

  const MINUTE_MS = 60_000;
  const NOW = Date.now();
  const TASK_ID = STORY_TASK_IDS.auditSubagent;
  const DESCRIPTION = "Audit the billing webhook retries";
  const STARTED_AT = NOW - 7 * MINUTE_MS;

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };

  const MESSAGED_PARTS: ReadonlyArray<AllParts> = [
    mainAgentMessagePart(
      "Audit the billing webhook retries. List every place a delivery is retried.",
    ),
    ...SUBAGENT_PARTS,
    mainAgentMessagePart("Also check what happens when the retry cap is hit. Does it dead-letter?"),
    { type: "step-start" },
    {
      type: "text",
      text: "When the cap is hit the job moves the delivery to the dead-letter queue and logs it.",
      state: "done",
    },
  ];

  const LONG_FAILURE = Array.from(
    { length: 24 },
    (_, index) =>
      `at retryWebhook (src/billing/webhooks.ts:${120 + index}:7) while replaying delivery ${index + 1}`,
  ).join("\n");

  const TASK_FIELDS: Readonly<Record<Scenario, Partial<ConversationTask>>> = {
    running: { state: "Running", activity: "Reading src/billing/webhooks.ts" },
    long: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    completed: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    messaged: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    failed: {
      state: "Failed",
      finishedAt: NOW - 3 * MINUTE_MS,
      summary: "The provider rate limited the subagent. Try again in a few minutes.",
    },
    failedLong: { state: "Failed", finishedAt: NOW - 3 * MINUTE_MS, summary: LONG_FAILURE },
    frozen: {
      state: "Cancelled",
      finishedAt: NOW - 4 * MINUTE_MS,
      summary: "Stopped when the turn ended",
    },
    lost: { state: "Lost", updatedAt: NOW - 6 * MINUTE_MS },
    missing: { state: "Completed" },
    loading: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
    empty: { state: "Completed", finishedAt: NOW - 2 * MINUTE_MS },
  };

  const TRANSCRIPTS: Readonly<Record<Scenario, Transcript>> = {
    running: { parts: UNFINISHED_SUBAGENT_PARTS, settled: false },
    long: { parts: LONG_SUBAGENT_PARTS, settled: true },
    completed: { parts: SUBAGENT_PARTS, settled: true },
    messaged: { parts: MESSAGED_PARTS, settled: true },
    failed: { parts: SUBAGENT_PARTS.slice(0, 6), settled: true },
    failedLong: { parts: SUBAGENT_PARTS.slice(0, 6), settled: true },
    frozen: { parts: UNFINISHED_SUBAGENT_PARTS, settled: true },
    lost: { parts: SUBAGENT_PARTS.slice(0, 9), settled: true },
    missing: { parts: undefined, settled: true },
    loading: { parts: undefined, settled: true },
    empty: { parts: undefined, settled: true },
  };

  const initial = untrack(() => scenario);
  const transcript = TRANSCRIPTS[initial];
  const task = conversationTask({
    id: TASK_ID,
    kind: "Subagent",
    toolCallId: "toolu_audit",
    description: DESCRIPTION,
    startedAt: STARTED_AT,
    updatedAt: NOW - 2000,
    subagentConversationId: initial === "empty" ? null : SUBAGENT_STORY_CONVERSATION_ID,
    ...TASK_FIELDS[initial],
  });
  const viewFor = subagentStoryView({
    tasks: initial === "missing" ? [] : [task],
    rows:
      transcript.parts === undefined
        ? undefined
        : subagentStoryRows({
            parts: transcript.parts,
            settled: transcript.settled,
            startedAt: STARTED_AT,
          }),
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {
      preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }),
      run: () => Promise.resolve([]),
    },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize signature
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        return viewFor(queryName, args).current;
      },
      get details() {
        return viewFor(queryName, args).details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutate: () => undefined,
  });
  provideConversationActivity(() => ({ conversationId: FIXTURE_CONVERSATION_ID, turnLive: true }));
</script>

<QueryClientProvider client={queryClient}>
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
      />
    </div>
  </Tooltip.Provider>
</QueryClientProvider>
