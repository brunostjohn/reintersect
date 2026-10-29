<script lang="ts">
  import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import type { CitationDataAdapter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { provenanceAttrsToHtml } from "@reintersect/tiptap/isomorphic";
  import * as Drawer from "@reintersect/ui/components/Drawer";
  import * as Popover from "@reintersect/ui/components/Popover";
  import * as ScrollArea from "@reintersect/ui/components/ScrollArea";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { cn, mergeProps } from "@reintersect/ui/utils";
  import { useHydratedIsPhone } from "#svelte/hydratedIsPhone.svelte.ts";
  import { conversationTitleLabel } from "#svelte/nodes/mention/displayLabel.ts";
  import CitationPrefetch from "./CitationPrefetch.svelte";
  import CitationSource from "./CitationSource.svelte";
  import { citationAnchor } from "./citationAnchor";
  import { prefetchedCitationSources, shownCitationSources } from "./citationSources.ts";
  import { useDecisionContext } from "./decisionContext.ts";
  import ResourceCitationSource from "./ResourceCitationSource.svelte";

  interface Props {
    children: Snippet;
    data: CitationDataAdapter;
    sources: readonly ProvenanceSource[];
    editable?: boolean;
  }

  const { children, data, sources, editable = false }: Props = $props();

  const isPhone = useHydratedIsPhone();
  const decisionContext = useDecisionContext();
  const postTitle = $derived(conversationTitleLabel(decisionContext?.().post, ""));

  let open = $state(false);
  let anchor = $state.raw<ReturnType<typeof citationAnchor>>();
  const intent = usePrefetchIntent();
  const prefetch = $derived(data.useCitationSourcePrefetch);
  const shownSources = $derived(shownCitationSources(sources));
  const messageSources = $derived(prefetchedCitationSources(sources));

  const buttonRole = $derived(editable ? {} : { role: "button", tabindex: 0 });

  const keepEditorFocus = (event: Event) => {
    if (editable) event.preventDefault();
  };

  const announceOpen = (next: boolean) => {
    if (next) data.onOpen?.(sources);
  };

  const selectingText = (event: MouseEvent & { currentTarget: HTMLSpanElement }) =>
    editable && event.currentTarget.ownerDocument.getSelection()?.isCollapsed === false;
</script>

{#if isPhone.current}
  <Drawer.Root bind:open onOpenChange={announceOpen}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger><Drawer.Content class="max-h-[90dvh] overflow-hidden">
      <Drawer.Title class="sr-only">{m.editor_provenance_sources_title()}</Drawer.Title>
      <div class="min-h-0 pb-6 pt-2">{@render sourceList()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open onOpenChange={announceOpen}>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger><Popover.Content
      customAnchor={anchor}
      onOpenAutoFocus={keepEditorFocus}
      onCloseAutoFocus={keepEditorFocus}
      class="w-[min(calc(100vw-2rem),470px)] overflow-hidden rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      sideOffset={8}
    >
      {@render sourceList()}
    </Popover.Content>
  </Popover.Root>
{/if}

<!-- biome-ignore format: whitespace inside the trigger renders as text in story sentences -->
{#snippet trigger(props: Record<string, unknown>)}
  <span
    {@attach intent.attach}
    {...mergeProps({
      onclick: (event: MouseEvent & { currentTarget: HTMLSpanElement }) => {
        if (selectingText(event)) {
          event.preventDefault();
          return;
        }

        anchor = citationAnchor(event.currentTarget, event.detail > 0 ? event : undefined);
      },
      onkeydown: (event: KeyboardEvent & { currentTarget: HTMLSpanElement }) => {
        if (event.key === "Enter" || event.key === " ") anchor = citationAnchor(event.currentTarget);
      },
    }, props)}
    {...provenanceAttrsToHtml({ sources })}
    {...buttonRole}
    class={cn(
      "underline-offset-[3px] transition-colors hover:decoration-muted-foreground/70 hover:underline focus-visible:underline focus-visible:decoration-muted-foreground/70 focus-visible:outline-none",
      editable ? "cursor-text" : "cursor-pointer",
    )}
    >{#if prefetch && (intent.active || open)}{#each messageSources as source (`${source.kind}:${source.ref}`)}<CitationPrefetch {prefetch} kind={source.kind} ref={source.ref} />{/each}{/if}{@render children()}</span
  >
{/snippet}

{#snippet sourceList()}
  <ScrollArea.Root
    class="[&_[data-scroll-area-viewport]]:max-h-[320px] [&:has([data-scroll-area-scrollbar])_[data-scroll-area-viewport]]:pr-2.5"
    type="auto"
  >
    <div class="flex items-center gap-2 px-4 pt-3 text-xs">
      <span class="shrink-0 font-medium text-muted-foreground">
        {m.editor_provenance_citation_count({ count: sources.length })}
      </span>
      {#if postTitle !== ""}
        <span class="ml-auto min-w-0 truncate text-muted-foreground/80">{postTitle}</span>
      {/if}
    </div>

    <div class="flex flex-col gap-0.5 px-1.5 pb-2.5 pt-2">
      {#each shownSources as source, index (`${source.ref}:${index}`)}
        {#if source.kind === "resource"}
          <ResourceCitationSource {data} {source} onNavigate={() => (open = false)} />
        {:else}
          <CitationSource
            {data}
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
