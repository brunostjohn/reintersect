<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";
  import { agentKindIcon, agentKindName } from "./agentKind";

  interface Props {
    agent: ConversationType;
  }

  const { agent }: Props = $props();

  const AgentIcon = $derived(agentKindIcon(agent));
  const name = $derived(agentKindName(agent));
</script>

<Tooltip.Root>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <span
        {...props}
        class="inline-flex h-10 shrink-0 cursor-default items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring @xl:px-4"
      >
        <span aria-hidden="true" class="flex shrink-0"><AgentIcon class="size-4" /></span>
        <span class="sr-only @xl:not-sr-only">{name}</span>
      </span>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="max-w-64 text-balance">
    <p>{m.agents_agent_label_locked({ agent: name })}</p>
  </Tooltip.Content>
</Tooltip.Root>
