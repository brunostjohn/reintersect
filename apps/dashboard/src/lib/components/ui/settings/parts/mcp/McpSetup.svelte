<script lang="ts">
  import type { McpClient, McpClientId } from "./types";
  import { Tabs } from "@reintersect/ui";
  import { API_URL } from "$lib/constants";
  import McpSetupSteps from "./McpSetupSteps.svelte";

  interface Props {
    clients: ReadonlyArray<McpClient>;
    initial: McpClientId;
    label: string;
  }

  const { clients, initial, label }: Props = $props();

  const serverUrl = `${API_URL}/mcp`;

  // svelte-ignore state_referenced_locally
  let selected = $state<McpClientId>(initial);
</script>

<Tabs.Root
  bind:value={selected}
  class="overflow-hidden rounded-xl border border-muted-foreground/20"
>
  <Tabs.List
    aria-label={label}
    class="flex h-auto w-full flex-col gap-0 rounded-none bg-transparent p-0 sm:flex-row"
  >
    {#each clients as client (client.id)}
      <Tabs.Trigger
        value={client.id}
        class="flex h-auto w-full flex-row items-center justify-start gap-2.5 rounded-none px-4 py-3 font-normal text-muted-foreground transition-colors first:rounded-t-[11px] focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=inactive]:hover:bg-muted/30 data-[state=inactive]:hover:text-foreground data-[state=active]:bg-muted/50 data-[state=active]:text-foreground data-[state=active]:shadow-none sm:min-w-0 sm:flex-1 sm:flex-col sm:justify-center sm:gap-1.5 sm:px-2 sm:first:rounded-t-none sm:first:rounded-tl-[11px] sm:last:rounded-tr-[11px]"
      >
        <client.icon class="size-5" aria-hidden="true" />
        <span class="max-w-full truncate text-[13px]">{client.label}</span>
      </Tabs.Trigger>
    {/each}
  </Tabs.List>

  {#each clients as client (client.id)}
    <Tabs.Content
      value={client.id}
      class="mt-0 border-t border-border/70 px-4 py-6 focus-visible:outline-none sm:px-6"
    >
      <McpSetupSteps steps={client.steps(serverUrl)} />
    </Tabs.Content>
  {/each}
</Tabs.Root>
