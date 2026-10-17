<script lang="ts">
  import type { TranscriptOutcome, TranscriptSummary } from "@reintersect/database/agentTranscript";
  import type { RunWaitingStoryState } from "$lib/components/teams/postView/agentReplyBlocks/runWaitingStoryFixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import {
    isRunWaitingStoryState,
    RUN_WAITING_STORY_CONNECTIONS_VIEW,
    runWaitingStoryFields,
  } from "$lib/components/teams/postView/agentReplyBlocks/runWaitingStoryFixtures";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";
  import AgentExecutionPreview from "./AgentExecutionPreview.svelte";

  type PreviewStoryState =
    | "loading"
    | "error"
    | "empty"
    | "populated"
    | "queued"
    | "failed"
    | RunWaitingStoryState;

  interface Props {
    state?: PreviewStoryState;
  }

  const { state = "populated" }: Props = $props();

  const FAILED_OUTCOME: TranscriptOutcome = {
    anchor: 1,
    kind: "failed",
    sentence: "Linear could not authenticate either connection.",
  };

  const SESSION = { memberId: "member-austin", userId: "user-austin", orgId: "story-org" };

  const now = Date.now();
  const queryClient = new QueryClient();
  const details = () => {
    if (state === "loading") return { type: "unknown" };
    if (state === "error")
      return { type: "error", error: { name: "QueryError", message: "Unavailable" } };

    return { type: "complete" };
  };

  const settledFields = () => ({
    ...turnStateFixture({
      id: "agentpreviewstory",
      messageCount: 2,
      generationRequestedAt: state === "queued" ? now : null,
      hasError: state === "failed",
    }),
    toolApprovals: [],
    assistantMessages:
      state === "queued"
        ? []
        : [
            {
              message: {
                id: "assistantpreviewstory",
                role: "assistant",
                parts: [],
                metadata: {
                  timing: { startedAt: now - 60_000, finishedAt: now - 39_000, steps: [] },
                },
              },
              transcriptSummary: {
                partCount: 2,
                stepCount: 1,
                lastSegment: null,
                chainCount: 1,
                pendingClientTools: [],
                outcome: state === "failed" ? FAILED_OUTCOME : null,
                latestProgress: null,
                latestActivity: null,
                citations: [],
                inlineAttachmentIds: [],
                fileChangeFingerprints: [],
                facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
                lastText:
                  state === "failed"
                    ? "Trying the personal connection."
                    : "Created the replication-lag alarm task and linked the recovery runbook. Bruno owns the runbook; Fabia owns the alert configuration.",
              } satisfies TranscriptSummary,
            },
          ],
  });

  const run = () => {
    if (state === "loading" || state === "error" || state === "empty") return undefined;

    return {
      id: "agentpreviewstory",
      title: "Execute: Retro: Friday’s Zero sync outage",
      memberId: SESSION.memberId,
      createdAt: now - 60_000,
      modelId: "claude-opus-5-5",
      modelProvider: "AnthropicClaudeCode",
      ...(isRunWaitingStoryState(state)
        ? runWaitingStoryFields({ id: "agentpreviewstory", state, now })
        : settledFields()),
    };
  };

  setIsPhoneContext();
  setStoryZero(
    (queryName) =>
      queryName === "mcpConnections.mine"
        ? RUN_WAITING_STORY_CONNECTIONS_VIEW
        : { current: run(), details: details() },
    undefined,
    SESSION,
  );
</script>

<QueryClientProvider client={queryClient}>
  <AgentExecutionPreview conversationId="agentpreviewstory" />
</QueryClientProvider>
