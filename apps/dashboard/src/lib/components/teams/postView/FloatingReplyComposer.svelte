<script lang="ts">
  import type { Snippet } from "svelte";
  import type { floatingReplyPane } from "./floatingReplyPane.svelte";
  import CornerUpLeft from "@lucide/svelte/icons/corner-up-left";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn, ScrollArea } from "@reintersect/ui";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { dismissComposerOnSwipe } from "./composerTouchGesture";
  import { POST_FLOATING_SURFACE_CLASS } from "./postFloatingSurface";

  interface Props {
    bounds: ReturnType<typeof floatingReplyPane>["bounds"];
    targetLabel: string;
    targetName?: string;
    targetHint?: string;
    hasTarget: boolean;
    targetPending?: boolean;
    targetError?: boolean;
    expanded?: boolean;
    onClearTarget: () => void;
    onTargetPressStart?: (event: MouseEvent) => void;
    onNavigateTarget: () => void;
    editor: Snippet;
    actions: Snippet;
    typing: Snippet;
    navigation?: Snippet;
    ref?: HTMLDivElement;
    height?: number;
    viewportInsetHeight?: number;
  }

  let {
    bounds,
    targetLabel,
    targetName,
    targetHint,
    hasTarget,
    targetPending = false,
    targetError = false,
    expanded = true,
    onClearTarget,
    onTargetPressStart,
    onNavigateTarget,
    editor,
    actions,
    typing,
    navigation,
    ref = $bindable(),
    height = $bindable(0),
    viewportInsetHeight = $bindable(0),
  }: Props = $props();

  let editorScrollArea = $state<HTMLDivElement | null>(null);
  let chromeHeight = $state(0);
  const availableHeight = $derived(Math.max(0, (bounds?.bottom ?? 0) - (bounds?.top ?? 0)));
  const editorMaxHeight = $derived(Math.max(48, availableHeight - 224));
  const mobileEditorMaxHeight = $derived(Math.max(0, availableHeight - chromeHeight));
  const status = $derived(
    [hasTarget ? targetLabel : m.circles_reply_target_post(), targetHint].filter(Boolean).join(" "),
  );

  const measure = (element: HTMLElement) => {
    const scrollArea = editorScrollArea;
    const context = element.querySelector<HTMLElement>(".composer-context");
    const update = () => {
      height = element.offsetHeight;
      chromeHeight = height - (scrollArea?.offsetHeight ?? 0);
      const rowHeight = Math.max(
        0,
        ...Array.from(context?.children ?? [], (child) => child.getBoundingClientRect().height),
      );
      const extraRows = Math.max(0, (context?.offsetHeight ?? 0) - rowHeight);
      viewportInsetHeight = height - (element.clientWidth < 448 ? extraRows : 0);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element, { box: "border-box" });
    if (scrollArea) observer.observe(scrollArea, { box: "border-box" });
    if (context) observer.observe(context, { box: "border-box" });
    return () => observer.disconnect();
  };
</script>

{#snippet target()}
  {#if hasTarget}
    <div
      class={cn(
        POST_FLOATING_SURFACE_CLASS,
        "composer-target mr-auto flex max-w-full min-w-0 items-center pr-1 text-xs transition-colors duration-150 motion-reduce:transition-none",
      )}
    >
      <button
        type="button"
        class="relative mr-2 flex min-h-8 min-w-0 items-center gap-1.5 rounded-full pl-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:text-muted-foreground @md:mr-0 @md:pl-3 @md:pr-2"
        disabled={targetPending || targetError}
        onclick={onNavigateTarget}
        onpointerdown={onTargetPressStart}
        onmousedown={onTargetPressStart}
        aria-label={targetLabel}
      >
        <CornerUpLeft class="hidden size-3.5 shrink-0 text-muted-foreground @md:block" />
        <span class="truncate">
          {#if targetName && !targetPending && !targetError}
            <span class="hidden text-muted-foreground @md:inline"
              >{m.circles_reply_target_prefix()}</span
            >
            <span class="text-muted-foreground @md:font-medium @md:text-foreground"
              >{m.circles_reply_target_name_thread({ name: targetName })}</span
            >
          {:else}
            {targetLabel}
          {/if}
        </span>
      </button>
      <button
        type="button"
        aria-label={m.circles_reply_target_clear()}
        class="relative flex h-8 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @md:w-7"
        onclick={onClearTarget}
        onpointerdown={onTargetPressStart}
        onmousedown={onTargetPressStart}
      >
        <X class="size-3.5" />
      </button>
    </div>
  {/if}
{/snippet}

<div
  class="pointer-events-none fixed top-0 z-30 flex flex-col justify-end @container"
  style:left="{bounds?.left ?? 0}px"
  style:height="{Math.max(0, bounds?.bottom ?? 0)}px"
  style:--composer-viewport-bottom="{bounds?.bottom ?? 0}px"
  style:width="{bounds?.width ?? 0}px"
  style:visibility={bounds ? "visible" : "hidden"}
>
  <div
    data-lightbox-chrome="down"
    class="composer-content pointer-events-none shrink-0"
    style:--lightbox-exit="calc(100lvh - {bounds?.bottom ?? 0}px)"
    bind:this={ref}
    {@attach measure}
  >
    <section
      aria-label={m.circles_reply_composer_label()}
      data-testid="post-floating-composer"
      class="pointer-events-auto relative mx-auto flex max-w-screen-xl touch-pinch-zoom flex-col gap-2.5 px-2 @md:gap-2 sm:px-6 lg:px-8 [@container_(max-width:479px)]:px-3"
      {@attach dismissComposerOnSwipe}
    >
      <div
        aria-hidden="true"
        class="composer-bottom-fade pointer-events-none absolute inset-x-2 bg-background sm:inset-x-6 lg:inset-x-8 [@container_(max-width:479px)]:inset-x-3"
      ></div>
      <span class="sr-only" role="status" aria-atomic="true">
        {status}
      </span>
      <div
        class="composer-context relative grid min-w-0 items-center gap-x-2 gap-y-2.5 @md:gap-y-2"
      >
        <div class="composer-typing flex min-w-0 justify-end empty:hidden">
          {@render typing()}
        </div>
        <div
          class="composer-navigation flex min-w-0 justify-end empty:hidden"
          {@attach (element) => {
          const placement = hasTarget ? "above" : "inline";
          if (element.dataset.placement === placement) return;
          element.dataset.placement = placement;
          if (prefersReducedMotion.current || (bounds?.width ?? 0) >= 448) return;
          const animation = element.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 180,
            easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          });
          return () => animation.cancel();
        }}
        >
          {#if navigation}
            {@render navigation()}
          {/if}
        </div>
        {@render target()}
      </div>
      <div
        class="composer-box relative flex flex-col overflow-hidden border border-muted-foreground/25 pb-3 focus-within:border-muted-foreground/40"
        class:composer-expanded={expanded}
        {@attach (element) => {
          const preserveFocus = (event: MouseEvent) => {
            if (!(event.target instanceof Element)) return;
            if (event.target.closest(".composer-editor, .composer-actions")) return;
            if (!element.querySelector("[contenteditable=true]:focus")) return;
            event.preventDefault();
          };
          const offPointer = on(element, "pointerdown", preserveFocus);
          const offMouse = on(element, "mousedown", preserveFocus);
          return () => {
            offPointer();
            offMouse();
          };
        }}
      >
        <div
          aria-hidden="true"
          class={cn(POST_FLOATING_SURFACE_CLASS, "pointer-events-none absolute inset-0 rounded-[inherit] border-0")}
        ></div>
        <div
          data-post-reply-editor
          class="composer-editor relative min-w-0 flex-1"
          style:--composer-available-height="{editorMaxHeight}px"
          style:--composer-mobile-available-height="{mobileEditorMaxHeight}px"
        >
          <ScrollArea.Root
            bind:ref={editorScrollArea}
            type="auto"
            class="overflow-visible max-h-[min(var(--composer-mobile-max-height),var(--composer-mobile-available-height))] @md:max-h-[min(312.5px,var(--composer-available-height))] [&_[data-scroll-area-viewport]]:overscroll-contain [&_[data-scroll-area-viewport]]:[touch-action:pan-y_pinch-zoom]"
            scrollbarYClasses="mt-4 mr-1 h-[calc(100%-0.75rem)] w-1.5 border-0 p-0 [&_[data-scroll-area-thumb]]:bg-muted-foreground/40"
          >
            <div class="composer-editor-content pt-3">
              {@render editor()}
            </div>
          </ScrollArea.Root>
        </div>
        <div class="composer-toolbar-space" aria-hidden="true">
          <div class="overflow-hidden"><div class="h-10"></div></div>
        </div>
        <div class="composer-actions pointer-events-none absolute bottom-3 inset-x-3">
          {@render actions()}
        </div>
      </div>
    </section>
  </div>
</div>

<style>
  .composer-content {
    --composer-bottom-gap: 12px;
    --composer-bottom-padding: max(var(--composer-bottom-gap), var(--viewport-safe-bottom, 0px));
    padding-top: 8px;
    padding-bottom: var(--composer-bottom-padding);
  }
  .composer-bottom-fade {
    --composer-cover-extension: max(
      0px,
      calc(var(--viewport-height, 100dvh) - var(--composer-viewport-bottom))
    );
    height: calc(
      3rem +
      var(--composer-bottom-padding) -
      var(--composer-bottom-gap) +
      var(--composer-cover-extension)
    );
    bottom: calc(-1 * (var(--composer-bottom-padding) + var(--composer-cover-extension)));
    mask-image: linear-gradient(to bottom, transparent, black 2.25rem);
  }
  @media (pointer: coarse) {
    .composer-content {
      --composer-bottom-gap: 8px;
    }
    .composer-content:has(.composer-editor:focus-within) {
      --composer-bottom-gap: 0px;
    }
  }
  .composer-box {
    --composer-resize-duration: 100ms;
    border-radius: 24px;
    transition: border-color 150ms;
  }
  .composer-expanded {
    --composer-resize-duration: 180ms;
  }
  .composer-editor {
    --composer-mobile-max-height: 176px;
    padding: 0 32px;
  }
  .composer-expanded .composer-editor {
    padding: 0;
  }
  .composer-toolbar-space {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--composer-resize-duration) cubic-bezier(0.23, 1, 0.32, 1);
  }
  .composer-expanded .composer-toolbar-space {
    grid-template-rows: 1fr;
  }
  @container (width < 28rem) {
    @media (display-mode: standalone) {
      .composer-content {
        --composer-bottom-padding: max(
          0px,
          calc(max(var(--composer-bottom-gap), var(--viewport-safe-bottom, 0px)) - 8px)
        );
      }
    }
    .composer-box:not(.composer-expanded) {
      padding-bottom: 8px;
    }
    .composer-box:not(.composer-expanded) .composer-editor-content {
      padding-top: 8px;
    }
    .composer-box:not(.composer-expanded) .composer-actions :global(.composer-send) {
      display: none;
    }
    .composer-box:not(.composer-expanded) .composer-actions {
      top: 50%;
      bottom: auto;
      transform: translateY(-50%);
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
    .composer-toolbar-space {
      grid-template-rows: 1fr;
      transition: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .composer-box,
    .composer-toolbar-space {
      transition: none;
    }
  }
  .composer-context {
    grid-template-columns: fit-content(55%) minmax(0, 1fr);
  }
  .composer-context:has(.composer-typing:empty):not(
    :has(.composer-target, .composer-navigation button)
  ) {
    display: none;
  }
  .composer-typing {
    grid-column: 2;
    grid-row: 1;
  }
  .composer-navigation {
    grid-column: 2;
    grid-row: 1;
  }
  .composer-context:not(:has(.composer-target)) .composer-typing {
    grid-column: 1;
  }
  .composer-navigation:not(:has(button)) {
    display: none;
  }
  .composer-target {
    grid-column: 1;
    grid-row: 2;
  }
  .composer-context:has(.composer-target) .composer-typing {
    grid-row: 2;
  }
  .composer-target button::before {
    content: "";
    position: absolute;
    inset-inline: 0;
    top: 50%;
    height: 44px;
    transform: translateY(-50%);
  }
  @media (pointer: coarse) {
    .composer-target button:last-child::before {
      left: -8px;
      right: -12px;
    }
  }
  @media (hover: hover) {
    .composer-target:has(button:enabled:hover) {
      background-color: hsl(var(--muted) / 0.6);
      border-color: hsl(var(--muted-foreground) / 0.3);
    }
  }
  .composer-target:has(button:enabled:active) {
    background-color: hsl(var(--muted) / 0.8);
  }
  .composer-context:has(.composer-typing:empty) .composer-target {
    grid-column: 1 / -1;
  }
  @container (width < 28rem) {
    .composer-context:has(.composer-typing:empty) .composer-target {
      grid-column: 1;
      grid-row: 1;
    }
  }
  .composer-context:not(:has(.composer-navigation button)) .composer-target,
  .composer-context:not(:has(.composer-navigation button)) .composer-typing {
    grid-row: 1;
  }
  @container (min-width: 28rem) {
    .composer-target button:last-child::before {
      inset-inline: 0;
    }
    @media (pointer: coarse) {
      .composer-target button:last-child {
        width: 44px;
      }
    }
    .composer-context {
      grid-template-columns: fit-content(75%) minmax(0, 1fr);
    }
    .composer-navigation {
      grid-column: 1 / -1;
      justify-content: center;
    }
    .composer-typing {
      grid-row: 2;
    }
    .composer-context:not(:has(.composer-target)) .composer-typing {
      grid-column: 1 / -1;
    }
  }
  @container (min-width: 42rem) {
    .composer-context {
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    }
    .composer-context:has(.composer-target) .composer-typing,
    .composer-typing {
      grid-column: 3;
      grid-row: 1;
    }
    .composer-navigation {
      grid-column: 2;
    }
    .composer-target {
      grid-column: 1;
      grid-row: 1;
    }
    .composer-context:has(.composer-typing:empty) .composer-target {
      grid-column: 1;
    }
    .composer-context:not(:has(.composer-target)) .composer-typing {
      grid-column: 3;
    }
  }
  .composer-editor :global(.tiptap) {
    min-height: 1.5rem;
  }
</style>
