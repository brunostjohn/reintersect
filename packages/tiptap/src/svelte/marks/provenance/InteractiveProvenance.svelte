<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ProvenanceSource } from "#isomorphic/provenance/attrs.ts";
  import { Drawer, Popover, ScrollArea, useIsPhone } from "@reintersect/ui";
  import CitationSource from "./CitationSource.svelte";

  interface Props {
    children: Snippet;
    sources: readonly ProvenanceSource[];
  }

  const { children, sources }: Props = $props();

  const isPhone = useIsPhone();

  let open = $state(false);
</script>

{#if isPhone.current}
  <Drawer.Root bind:open>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh] overflow-hidden">
      <Drawer.Title class="sr-only">Citation sources</Drawer.Title>
      <div class="min-h-0 pb-6 pt-2">{@render sourceList()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>

    <Popover.Content
      class="w-[min(calc(100vw-2rem),394px)] overflow-hidden rounded-[10px] border border-border bg-popover p-0 shadow-2xl"
      sideOffset={8}
    >
      {@render sourceList()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <!-- biome-ignore lint/a11y/useSemanticElements: a button is inline-flex, so a cited sentence could not wrap across lines -->
  <span
    {...props}
    role="button"
    tabindex="0"
    class="cursor-pointer underline-offset-[3px] transition-colors hover:decoration-muted-foreground/70 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >{@render children()}</span
  >
{/snippet}

{#snippet sourceList()}
  <ScrollArea.Root class="max-h-[320px]" type={sources.length > 2 ? "always" : "hover"}>
    <div class="flex flex-col gap-1">
      {#each sources as source, index (`${source.ref}:${index}`)}
        <CitationSource
          kind={source.kind}
          ref={source.ref}
          quote={source.quote}
          onNavigate={() => (open = false)}
        />
      {/each}
    </div>
  </ScrollArea.Root>
{/snippet}
