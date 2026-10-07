<script lang="ts">
  import type { AgentErrorData } from "@reintersect/background-jobs/ai";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import AgentLimitErrorCard from "./AgentLimitErrorCard.svelte";

  type AccountsState = "loading" | "error" | "empty" | "limited" | "freeing" | "ready";

  interface Props {
    accounts?: AccountsState;
    resumeFails?: boolean;
  }

  const { accounts = "limited", resumeFails = false }: Props = $props();

  const HOUR_MS = 3_600_000;
  const FREES_IN_MS = 10_000;
  const RESETS_AT = Math.floor((Date.now() + 9 * HOUR_MS) / 1000);
  const FREES_AT = Date.now() + FREES_IN_MS;

  let nextAttemptAt = $state<number | undefined>();

  const data = $derived<AgentErrorData>({
    kind: "provider-usage-limit",
    phase: "failed",
    provider: "AnthropicClaudeCode",
    title: "All 2 Anthropic accounts reached their limits",
    detail:
      "Every Anthropic account you connected is at its plan limit. Add another account or wait for a reset.",
    resetsAt: RESETS_AT,
    attempt: 1,
    failedStreamId: "stream-story",
    retryable: false,
    ...(nextAttemptAt === undefined ? {} : { nextAttemptAt }),
  });

  const account = (id: string, limitedUntil: number | null) => ({
    id,
    provider: "AnthropicClaudeCode",
    accountEmail: `${id}@reintersect.com`,
    refreshFailedAt: null,
    limitedUntil,
    scopedLimits: [],
  });

  const accountsView = () => {
    if (accounts === "loading") return { current: undefined, details: UNKNOWN };
    if (accounts === "error") return { current: undefined, details: ERRORED };
    if (accounts === "empty") return { current: [], details: COMPLETE };
    if (accounts === "limited") {
      return {
        current: [account("bruno", RESETS_AT * 1000), account("fabia", RESETS_AT * 1000)],
        details: COMPLETE,
      };
    }
    if (accounts === "freeing") {
      return {
        current: [account("bruno", RESETS_AT * 1000), account("fabia", FREES_AT)],
        details: COMPLETE,
      };
    }

    return {
      current: [account("bruno", RESETS_AT * 1000), account("austin", null)],
      details: COMPLETE,
    };
  };

  setStoryZero(accountsView, () => {
    if (resumeFails) return Promise.reject(new Error("The resume couldn't be scheduled"));

    nextAttemptAt = (RESETS_AT + 60) * 1000;

    return Promise.resolve();
  });
</script>

<main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
  <div class="mx-auto max-w-2xl">
    <AgentLimitErrorCard
      {data}
      conversationId="conversation-story"
      assistantMessageId="message-story"
      canWrite
      onRetry={() => undefined}
    />
  </div>
</main>
