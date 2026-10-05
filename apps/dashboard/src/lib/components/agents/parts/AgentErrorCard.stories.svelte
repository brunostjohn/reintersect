<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { agentErrorData } from "@reintersect/database/agentFixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentErrorCard from "./AgentErrorCard.svelte";

  const noop = () => undefined;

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
