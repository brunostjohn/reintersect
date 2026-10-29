<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { StoryDocumentChromeSlot, StoryEditorSlot } from "./types";
  import { StoryEndSpace, StoryStaticBody } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { ElementSize } from "runed";
  import { useStoryDocumentReadiness } from "./storyDocumentReadiness.svelte";
  import { StoryTitleSlots } from "./storyTitleSlots.svelte";

  interface Props {
    content: JSONContent;
    memoKey: string;
    live: boolean;
    editor?: Snippet<[StoryEditorSlot]>;
    actions?: Snippet;
    status?: Snippet;
    chrome?: Snippet<[StoryDocumentChromeSlot]>;
    footer?: Snippet;
    notice?: Snippet;
    class?: string;
  }

  const {
    content,
    memoKey,
    live,
    editor,
    actions,
    status,
    chrome,
    footer,
    notice,
    class: className,
  }: Props = $props();

  const readiness = useStoryDocumentReadiness();

  let root = $state<HTMLElement | null>(null);
  let staticLayer = $state<HTMLElement | null>(null);
  let liveLayer = $state<HTMLElement | null>(null);
  let actionsCluster = $state<HTMLElement | null>(null);
  let statusLine = $state<HTMLElement | null>(null);
  let controller = $state.raw<TiptapController | null>(null);

  const showsLive = $derived(live && controller !== null);
  const liveEditor = $derived(showsLive && controller?.isAttached ? controller.editor : null);

  const actionsSize = new ElementSize(() => actionsCluster);
  const statusSize = new ElementSize(() => statusLine);
  const slots = new StoryTitleSlots({
    root: () => root,
    layer: () => (showsLive ? liveLayer : staticLayer),
  });

  const statusGap = $derived(status ? statusSize.height + 22 : 16);

  const onready = (next: TiptapController | null) => {
    controller = next;
  };

  const armReadiness: Attachment<HTMLElement> = () => {
    readiness?.arm();
  };
</script>

<div class={cn("@container/story", className)}>
  <div
    bind:this={root}
    class="relative @[40rem]/story:[--story-title-actions-width:calc(var(--story-actions-measured)_+_0.75rem)] [&_[data-story-title-row]]:mb-[var(--story-status-gap)]"
    style:--story-actions-measured="{actionsSize.width}px"
    style:--story-status-gap="{statusGap}px"
    data-story-document=""
    data-story-live={showsLive ? "" : undefined}
  >
    {#if actions}
      <div
        class="flex justify-end pb-3 @[40rem]/story:absolute @[40rem]/story:end-0 @[40rem]/story:z-10 @[40rem]/story:h-[1.875rem] @[40rem]/story:items-center @[40rem]/story:pb-0"
        style:top={slots.titleTop === null ? undefined : `${slots.titleTop}px`}
      >
        <div bind:this={actionsCluster} class="flex items-center gap-1.5">
          {@render actions()}
        </div>
      </div>
    {/if}

    {#if status}
      <div
        bind:this={statusLine}
        class={cn("absolute inset-x-0 z-[1]", slots.titleBottom === null && "invisible")}
        style:top={slots.titleBottom === null ? "0px" : `${slots.titleBottom + 6}px`}
      >
        {@render status()}
      </div>
    {/if}

    {#if !showsLive}
      <div bind:this={staticLayer} {@attach armReadiness} data-story-layer="static">
        <StoryStaticBody {content} {memoKey} />
      </div>
    {/if}

    {#if editor}
      <div
        bind:this={liveLayer}
        class={cn(!showsLive && "invisible absolute inset-x-0 top-0")}
        inert={!showsLive}
        aria-hidden={!showsLive}
        data-story-layer="live"
      >
        {@render editor({ onready })}
      </div>

      <StoryEndSpace {content} editor={liveEditor} />
    {/if}

    {@render footer?.()}

    {@render chrome?.({ controller, live: showsLive, staticLayer })}

    {#if notice}
      <div class="pointer-events-none sticky bottom-4 z-10 h-0">
        <div class="absolute inset-x-0 bottom-0 flex justify-center">
          <div class="pointer-events-auto">{@render notice()}</div>
        </div>
      </div>
    {/if}
  </div>
</div>
