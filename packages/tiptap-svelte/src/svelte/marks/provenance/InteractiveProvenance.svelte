<script lang="ts">
  import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, Popover, ScrollArea, useIsPhone } from "@reintersect/ui";
  import { getPostMentionDisplayLabel } from "#svelte/nodes/mention/displayLabel.ts";
  import CitationSource from "./CitationSource.svelte";
  import { useDecisionContext } from "./decisionContext.ts";

  interface Props {
    children: Snippet;
    sources: readonly ProvenanceSource[];
  }

  const { children, sources }: Props = $props();

  const isPhone = useIsPhone();
  const decisionContext = useDecisionContext();
  const postTitle = $derived(getPostMentionDisplayLabel(decisionContext?.().post.title, "").trim());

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
      <Drawer.Title class="sr-only">{m.editor_provenance_sources_title()}</Drawer.Title>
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
      class="w-[min(calc(100vw-2rem),470px)] overflow-hidden rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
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
  <ScrollArea.Root
    class="[&_[data-scroll-area-viewport]]:max-h-[320px]"
    type={sources.length > 2 ? "always" : "hover"}
  >
    <div class="flex items-center gap-2 px-4 pt-3 text-xs">
      <span class="shrink-0 font-medium text-muted-foreground">
        {sources.length}
        {sources.length === 1 ? "citation" : "citations"}
      </span>
      {#if postTitle !== ""}
        <span class="ml-auto min-w-0 truncate text-muted-foreground/80">{postTitle}</span>
      {/if}
    </div>

    <div class="flex flex-col gap-0.5 px-1.5 pb-2.5 pt-2">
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
