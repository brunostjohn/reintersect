<script module lang="ts">
  import type { AgentErrorData } from "@reintersect/background-jobs/ai";
  import type { ComponentProps } from "svelte";
  import { agentErrorData } from "@reintersect/database/agentFixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentErrorCard from "./AgentErrorCard.svelte";

  const noop = () => undefined;

  const HOUR_MS = 3_600_000;

  const resetIn = (hours: number) => Math.floor((Date.now() + hours * HOUR_MS) / 1000);

  const sessionStart: AgentErrorData = {
    kind: "session-start",
    phase: "failed",
    provider: "AnthropicClaudeCode",
    title: "Claude Code couldn't start its session",
    detail: "Its workspace didn't come up. Try again in a moment.",
    retryable: true,
  };

  const streamStopped: AgentErrorData = {
    kind: "stream-failed",
    phase: "failed",
    provider: null,
    title: "Codex's reply stream stopped",
    detail:
      "The connection dropped before the reply finished. Try again to pick up where it stopped.",
    retryable: true,
  };

  const publishFailed: AgentErrorData = {
    kind: "publish-failed",
    phase: "failed",
    provider: "AnthropicClaudeCode",
    title: "Claude Code couldn't publish its work",
    detail:
      ".env.local looks like it holds a secret, so nothing in acme/widget was committed. Delete it or add it to .gitignore, then try again.",
    retryable: false,
  };

  const accountSwitched: AgentErrorData = {
    kind: "account-switched",
    phase: "recovered",
    provider: "AnthropicClaudeCode",
    title: "Continued on fabia@reintersect.com (Max)",
    retryable: false,
  };

  const draftPublished: AgentErrorData = {
    kind: "draft-published",
    phase: "recovered",
    provider: "OpenAICodex",
    title: "Opened draft PR #42 in acme/widget with the unpublished work",
    retryable: false,
  };

  const allLimited = (fields: Partial<AgentErrorData> = {}): AgentErrorData => ({
    kind: "provider-usage-limit",
    phase: "failed",
    provider: "AnthropicClaudeCode",
    title: "All 2 Anthropic accounts reached their limits",
    detail:
      "Every Anthropic account you connected is at its plan limit. Add another account or wait for a reset.",
    resetsAt: resetIn(9),
    attempt: 1,
    failedStreamId: "stream-story",
    retryable: false,
    ...fields,
  });

  const autoResume = allLimited({
    detail:
      "Every Anthropic account you connected is at its limit. Reintersect picks this reply back up when the first one resets.",
    resetsAt: resetIn(2),
    nextAttemptAt: (resetIn(2) + 60) * 1000,
  });

  const rejectedWithMessage: AgentErrorData = {
    kind: "provider-rejected",
    phase: "failed",
    provider: "OpenAICodex",
    title: "OpenAI rejected the request",
    detail: "OpenAI said: The model gpt-9 does not exist or you do not have access to it.",
    retryable: false,
  };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Agent error card",
    component: AgentErrorCard,
    render: template,
    parameters: { layout: "fullscreen" },
    args: {
      data: agentErrorData({ kind: "provider-overloaded", phase: "failed" }),
      canWrite: true,
      onRetry: noop,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof AgentErrorCard>)}
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <AgentErrorCard {...args} />
    </div>
  </main>
{/snippet}

<Story name="Failed" />

<Story name="Empty streamed payload" args={{ data: {} }} />

<Story
  name="Partial streamed error"
  args={{ data: { phase: "failed", title: "The run failed" } }}
/>

<Story
  name="Retrying"
  args={{
    data: agentErrorData({
      kind: "provider-overloaded",
      phase: "retrying",
      extras: { attempt: 2, maxAttempts: 3 },
    }),
  }}
/>

<Story
  name="Recovered"
  args={{ data: agentErrorData({ kind: "provider-overloaded", phase: "recovered" }) }}
/>

<Story
  name="Reconnect"
  args={{ data: agentErrorData({ kind: "provider-credentials", phase: "failed" }) }}
/>

<Story
  name="Fresh session"
  args={{ data: agentErrorData({ kind: "session-unrecoverable", phase: "failed" }) }}
/>

<Story
  name="Fresh session, read-only"
  args={{
    data: agentErrorData({ kind: "session-unrecoverable", phase: "failed" }),
    canWrite: false,
  }}
/>

<Story name="Session start" args={{ data: sessionStart }} />

<Story name="Stream stopped" args={{ data: streamStopped }} />

<Story name="Publish failed" args={{ data: publishFailed }} />

<Story name="Account switched" args={{ data: accountSwitched }} />

<Story name="Draft PR opened" args={{ data: draftPublished }} />

<Story name="All accounts limited, auto-resume" args={{ data: autoResume }} />

<Story
  name="All accounts limited, resume when available"
  args={{ data: allLimited(), onResumeWhenAvailable: noop }}
/>

<Story
  name="All accounts limited, resume scheduled"
  args={{
    data: allLimited({ nextAttemptAt: (resetIn(9) + 60) * 1000 }),
    onResumeWhenAvailable: noop,
  }}
/>

<Story
  name="All accounts limited, another account ready"
  args={{ data: allLimited(), accountReady: true, onResumeWhenAvailable: noop }}
/>

<Story name="Rejected with provider message" args={{ data: rejectedWithMessage }} />
