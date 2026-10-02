<script lang="ts">
  import type { TranscriptOutcome, TranscriptSummary } from "@reintersect/database/agentTranscript";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import AgentExecutionPreview from "./AgentExecutionPreview.svelte";

  interface Props {
    state?: "loading" | "error" | "empty" | "populated" | "queued" | "failed";
  }

  const { state = "populated" }: Props = $props();

  const FAILED_OUTCOME: TranscriptOutcome = {
    anchor: 1,
    kind: "failed",
    sentence: "Linear could not authenticate either connection.",
  };

  const now = Date.now();
  const queryClient = new QueryClient();
  const noOp = () => undefined;
  const details = () => {
    if (state === "loading") return { type: "unknown" };
    if (state === "error")
      return { type: "error", error: { name: "QueryError", message: "Unavailable" } };

    return { type: "complete" };
  };

  setIsPhoneContext();
  setContext(ZERO_CONTEXT_KEY, {
    context: { memberId: "member-austin", userId: "user-austin", orgId: "story-org" },
    current: {},
    destroyView: noOp,
    materialize: () => ({
      current: ["loading", "error", "empty"].includes(state)
        ? undefined
        : {
            id: "agentpreviewstory",
            title: "Execute: Retro: Friday’s Zero sync outage",
            memberId: "member-austin",
            createdAt: now - 60_000,
            modelId: "claude-opus-5-5",
            modelProvider: "AnthropicClaudeCode",
            messageCount: 2,
            ongoingStreamId: null,
            generationRequestedAt: state === "queued" ? now : null,
            hasError: state === "failed",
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
          },
      details: details(),
      destroy: noOp,
      updateTTL: noOp,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <AgentExecutionPreview conversationId="agentpreviewstory" />
</QueryClientProvider>
