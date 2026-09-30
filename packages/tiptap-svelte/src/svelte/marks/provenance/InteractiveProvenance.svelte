<script lang="ts">
  import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { provenanceAttrsToHtml } from "@reintersect/tiptap/isomorphic";
  import { Drawer, mergeProps, Popover, ScrollArea, useIsPhone } from "@reintersect/ui";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { getPostMentionDisplayLabel } from "#svelte/nodes/mention/displayLabel.ts";
  import CitationPrefetch from "./CitationPrefetch.svelte";
  import CitationSource from "./CitationSource.svelte";
  import { citationAnchor } from "./citationAnchor";
  import { useDecisionContext } from "./decisionContext.ts";
  import ResourceCitationSource from "./ResourceCitationSource.svelte";

  interface Props {
    children: Snippet;
    sources: readonly ProvenanceSource[];
  }

  const { children, sources }: Props = $props();

  const isPhone = useIsPhone();
  const decisionContext = useDecisionContext();
  const postTitle = $derived(getPostMentionDisplayLabel(decisionContext?.().post.title, "").trim());

  let open = $state(false);
  let anchor = $state.raw<ReturnType<typeof citationAnchor>>();
  const intent = usePrefetchIntent();
  const messageSources = $derived(
    sources
      .map((source) => (source.kind === "resource" ? source.via : source))
      .filter((source) => source !== null)
      .filter(
        (source, index, all) =>
          all.findIndex((other) => other.kind === source.kind && other.ref === source.ref) ===
          index,
      )
      .slice(0, 8),
  );
</script>

{#if intent.active || open}
  {#each messageSources as source (`${source.kind}:${source.ref}`)}
    <CitationPrefetch kind={source.kind} ref={source.ref} />
  {/each}
{/if}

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
      customAnchor={anchor}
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
    {@attach intent.attach}
    {...mergeProps({
      onclick: (event: MouseEvent & { currentTarget: HTMLSpanElement }) => {
        anchor = citationAnchor(event.currentTarget, event.detail > 0 ? event : undefined);
      },
      onkeydown: (event: KeyboardEvent & { currentTarget: HTMLSpanElement }) => {
        if (event.key === "Enter" || event.key === " ") anchor = citationAnchor(event.currentTarget);
      },
    }, props)}
    {...provenanceAttrsToHtml({ sources })}
    role="button"
    tabindex="0"
    class="cursor-pointer underline-offset-[3px] transition-colors hover:decoration-muted-foreground/70 hover:underline focus-visible:underline focus-visible:decoration-muted-foreground/70 focus-visible:outline-none"
    >{@render children()}</span
  >
{/snippet}

{#snippet sourceList()}
  <ScrollArea.Root
    class="[&_[data-scroll-area-viewport]]:max-h-[320px] [&:has([data-scroll-area-scrollbar])_[data-scroll-area-viewport]]:pr-2.5"
    type="auto"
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
        {#if source.kind === "resource"}
          <ResourceCitationSource {source} onNavigate={() => (open = false)} />
        {:else}
          <CitationSource
            kind={source.kind}
            ref={source.ref}
            quote={source.quote}
            onNavigate={() => (open = false)}
          />
        {/if}
      {/each}
    </div>
  </ScrollArea.Root>
{/snippet}
