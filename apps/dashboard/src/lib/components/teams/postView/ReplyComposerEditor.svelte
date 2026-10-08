<script lang="ts">
  import type { Snippet } from "svelte";
  import Maximize2 from "@lucide/svelte/icons/maximize-2";
  import Minimize2 from "@lucide/svelte/icons/minimize-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, IsPhone, ScrollArea, Tooltip } from "@reintersect/ui";
  import { flushSync } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { dismissExpandedReply } from "./replyComposerExpansion";

  interface Props {
    children: Snippet;
    availableHeight: number;
    chromeHeight: number;
    canExpand: boolean;
    maximized?: boolean;
    scrollArea?: HTMLDivElement | null;
    onExpand?: () => void;
    onFocusEditor?: () => void;
  }

  let {
    children,
    availableHeight,
    chromeHeight,
    canExpand,
    maximized = $bindable(false),
    scrollArea = $bindable(null),
    onExpand,
    onFocusEditor,
  }: Props = $props();

  const isPhone = new IsPhone();
  const hasFinePointer = new MediaQuery("(pointer: fine)");
  const enabled = $derived(canExpand && !isPhone.current && hasFinePointer.current);
  let overflowing = $state(false);
  const enlarged = $derived(enabled && maximized);
  const showControl = $derived(enabled && (overflowing || enlarged));

  $effect(() => {
    if (!enabled) maximized = false;
  });
  const label = $derived(
    enlarged ? m.circles_reply_collapse_composer() : m.circles_reply_expand_composer(),
  );
  const normalMaxHeight = $derived(Math.max(48, availableHeight - 224));
  const enlargedHeight = $derived(Math.max(48, availableHeight * 0.8 - chromeHeight));

  const resize = (next: boolean) => {
    flushSync(() => {
      maximized = next;
    });
    onFocusEditor?.();
    if (next) onExpand?.();
  };

  const observeOverflow = (content: HTMLElement) => {
    const viewport = content.closest<HTMLElement>("[data-scroll-area-viewport]");
    if (!viewport) return;

    const measure = () => {
      overflowing = viewport.scrollHeight > viewport.clientHeight + 1;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(viewport);
    measure();
    return () => observer.disconnect();
  };
</script>

<div
  data-post-reply-editor
  data-expandable={enabled}
  data-maximized={enlarged}
  class="composer-editor relative min-w-0 flex-1"
  style:--composer-available-height="{normalMaxHeight}px"
  style:--composer-mobile-available-height="{Math.max(0, availableHeight - chromeHeight)}px"
  style:--composer-enlarged-height="{enlargedHeight}px"
  {@attach (element) => {
    if (!enlarged) return;
    return dismissExpandedReply({
      element,
      collapse: () => { maximized = false; },
      collapseAndFocus: () => resize(false),
    });
  }}
>
  <ScrollArea.Root
    bind:ref={scrollArea}
    type="auto"
    class={cn(
      "composer-scroll-area min-h-0 overflow-visible max-h-[min(var(--composer-mobile-max-height),var(--composer-mobile-available-height))] @md:max-h-[min(312.5px,var(--composer-available-height))] [&_[data-scroll-area-viewport]]:overscroll-contain [&_[data-scroll-area-viewport]]:[touch-action:pan-y_pinch-zoom]",
      enlarged && "@md:min-h-[var(--composer-enlarged-height)] @md:max-h-[var(--composer-enlarged-height)]",
    )}
    ontransitionend={(event) => {
      if (event.target !== scrollArea || event.propertyName !== "max-height") return;
      if (scrollArea?.contains(document.activeElement)) onFocusEditor?.();
    }}
    scrollbarYClasses="mt-4 mr-1 h-[calc(100%-0.75rem)] w-1.5 border-0 p-0 [&_[data-scroll-area-thumb]]:bg-muted-foreground/40"
  >
    <div
      class={cn("composer-editor-content pt-3", showControl && "pr-10")}
      {@attach observeOverflow}
    >
      {@render children()}
    </div>
  </ScrollArea.Root>
  {#if showControl}
    <div class="absolute right-3 top-2 z-10">
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="icon"
              class="size-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={label}
              aria-expanded={enlarged}
              onpointerdown={(event) => event.preventDefault()}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => resize(!enlarged)}
            >
              {#if enlarged}
                <Minimize2 class="size-4" />
              {:else}
                <Maximize2 class="size-4" />
              {/if}
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Portal><Tooltip.Content>{label}</Tooltip.Content></Tooltip.Portal>
      </Tooltip.Root>
    </div>
  {/if}
</div>

<style>
  .composer-editor {
    --composer-mobile-max-height: 176px;
    padding: 0 32px;
  }
  :global(.composer-expanded) .composer-editor {
    padding: 0;
  }
  @container (width < 28rem) {
    :global(.composer-box:not(.composer-expanded)) .composer-editor-content {
      padding-top: 8px;
    }
  }
  @media (display-mode: standalone) {
    .composer-editor {
      --composer-mobile-max-height: 224px;
    }
  }
  @container (min-width: 28rem) {
    .composer-editor {
      padding: 0;
    }
    .composer-editor[data-expandable="true"] :global(.composer-scroll-area) {
      transition:
        min-height 160ms cubic-bezier(0.23, 1, 0.32, 1),
        max-height 160ms cubic-bezier(0.23, 1, 0.32, 1);
    }
    .composer-editor[data-expandable="true"][data-maximized="true"] :global(.composer-scroll-area) {
      transition-duration: 200ms;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .composer-editor[data-expandable="true"] :global(.composer-scroll-area) {
      transition: none;
    }
  }
  .composer-editor :global(.tiptap) {
    min-height: 1.5rem;
  }
</style>
