<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import AgentExecutionPreview from "./AgentExecutionPreview.svelte";

  interface Props {
    state?: "loading" | "error" | "empty" | "populated" | "queued" | "failed";
  }

  const { state = "populated" }: Props = $props();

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
                        parts: [
                          {
                            type: "text",
                            text:
                              state === "failed"
                                ? "Trying the personal connection."
                                : "Created the replication-lag alarm task and linked the recovery runbook. Bruno owns the runbook; Fabia owns the alert configuration.",
                          },
                          ...(state === "failed"
                            ? [
                                {
                                  type: "tool-TaskFailed",
                                  toolCallId: "failed-preview",
                                  state: "output-available",
                                  input: {
                                    reason: "Linear could not authenticate either connection.",
                                  },
                                  output: {},
                                },
                              ]
                            : []),
                        ],
                        metadata: {
                          timing: { startedAt: now - 60_000, finishedAt: now - 39_000, steps: [] },
                        },
                      },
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
