<script lang="ts">
  import type { Snippet } from "svelte";
  import { Queue } from "@reintersect/ui";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";

  interface Props {
    count: number;
    label: string;
    defaultOpen?: boolean;
    children: Snippet;
  }

  const { count, label, defaultOpen = true, children }: Props = $props();

  // svelte-ignore state_referenced_locally
  let open = $state(defaultOpen);
  const contentPresence = createCollapsiblePresence(() => open);
</script>

<Queue.Section bind:open>
  <Queue.SectionTrigger class="bg-transparent hover:bg-muted/50 cursor-pointer px-2 py-0.5 text-xs">
    <Queue.SectionLabel {count} {label} class="gap-1.5 [&_svg]:size-3.5" />
  </Queue.SectionTrigger>

  <Queue.SectionContent
    class="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden"
  >
    {#if contentPresence.present}
      {@render children()}
    {/if}
  </Queue.SectionContent>
</Queue.Section>
