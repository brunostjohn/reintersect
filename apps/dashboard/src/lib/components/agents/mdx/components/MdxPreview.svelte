<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import GlobeIcon from "@lucide/svelte/icons/globe";
  import { isAllowedAgentLink } from "$lib/components/agents/mdx/agentHrefPolicy";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const url = $derived(stringAttr(attributes.url));
  const name = $derived(stringAttr(attributes.name) ?? "App preview");
  const href = $derived(url !== undefined && isAllowedAgentLink(url) ? url : undefined);
  const host = $derived(href === undefined ? undefined : new URL(href).host);
</script>

{#if href !== undefined}
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class="not-prose notiptap border-border/70 bg-muted/30 hover:bg-muted/60 my-3 flex w-fit max-w-full items-center gap-3 rounded-xl border p-3 no-underline"
  >
    <div class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-xl">
      <GlobeIcon class="text-muted-foreground size-5" />
    </div>
    <div class="flex min-w-0 max-w-72 flex-col gap-0.5">
      <span class="truncate text-sm leading-5 font-medium">{name}</span>
      <span class="text-muted-foreground truncate text-xs leading-4" title={href}>{host}</span>
    </div>
    <ArrowUpRight class="text-muted-foreground size-4 shrink-0" />
  </a>
{:else if url !== undefined}
  <p>{name}</p>
{/if}
