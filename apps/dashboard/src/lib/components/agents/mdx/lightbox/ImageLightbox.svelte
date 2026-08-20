<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { LightboxImage } from "./types";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import X from "@lucide/svelte/icons/x";
  import { Button, Dialog } from "@reintersect/ui";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { prefersReducedMotion } from "svelte/motion";
  import Filmstrip from "./Filmstrip.svelte";
  import { ImageFlick } from "./flick.svelte";

  const OPEN_DURATION_MS = 220;
  const OPEN_EASING = "cubic-bezier(0.22, 0.7, 0.28, 1)";
  const LOADER_DELAY_MS = 180;

  interface Props {
    images: readonly LightboxImage[];
    open?: boolean;
    index?: number;
    originRect?: DOMRect;
  }

  let { images, open = $bindable(false), index = $bindable(0), originRect }: Props = $props();

  let loadedUrl = $state<string>();
  let isSlow = $state(false);

  const activeImage = $derived(images[index]);
  const counterLabel = $derived(images.length > 1 ? `${index + 1} / ${images.length}` : "");
  const isLoading = $derived(activeImage !== undefined && loadedUrl !== activeImage.url);

  const canStep = (direction: 1 | -1) => images[index + direction] !== undefined;

  const step = (direction: 1 | -1) => {
    if (!canStep(direction)) return;

    index += direction;
  };

  const flick = new ImageFlick({ step, canStep });
  const stepBack = createHotkeyAttachment("ArrowLeft", () => step(-1));
  const stepForward = createHotkeyAttachment("ArrowRight", () => step(1));

  const dragTransform = $derived(
    flick.dragPx === 0 ? undefined : `translate3d(${flick.dragPx}px, 0, 0)`,
  );

  const focusOnOpen: Attachment<HTMLElement> = (element) => {
    element.focus();
  };

  const trackLoad: Attachment<HTMLImageElement> = (element) => {
    const url = activeImage?.url;

    if (url === undefined) return;

    if (element.complete && element.naturalWidth > 0) {
      loadedUrl = url;

      return;
    }

    const slowTimer = setTimeout(() => (isSlow = true), LOADER_DELAY_MS);

    const settle = () => {
      clearTimeout(slowTimer);
      loadedUrl = url;
      isSlow = false;
    };

    element.addEventListener("load", settle, { once: true });
    element.addEventListener("error", settle, { once: true });

    return () => {
      clearTimeout(slowTimer);
      isSlow = false;
      element.removeEventListener("load", settle);
      element.removeEventListener("error", settle);
    };
  };

  const growFromOrigin: Attachment<HTMLImageElement> = (element) => {
    const origin = originRect;

    if (origin === undefined || prefersReducedMotion.current) return;

    const grow = () => {
      const target = element.getBoundingClientRect();

      if (target.width === 0 || target.height === 0) return;

      const scale = Math.min(origin.width / target.width, origin.height / target.height);
      const shiftX = origin.left + origin.width / 2 - (target.left + target.width / 2);
      const shiftY = origin.top + origin.height / 2 - (target.top + target.height / 2);

      element.animate(
        [
          { transform: `translate(${shiftX}px, ${shiftY}px) scale(${scale})` },
          { transform: "none" },
        ],
        { duration: OPEN_DURATION_MS, easing: OPEN_EASING },
      );
    };

    if (element.complete) {
      grow();

      return;
    }

    element.addEventListener("load", grow, { once: true });

    return () => element.removeEventListener("load", grow);
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    hideClose
    tabindex={-1}
    onOpenAutoFocus={(event) => event.preventDefault()}
    overlayProps={{ class: "bg-background/50 dark:bg-background/50 backdrop-blur-md" }}
    class="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-transparent p-0 shadow-none focus:outline-none data-[state=closed]:!slide-out-to-left-0 data-[state=closed]:!slide-out-to-top-0 data-[state=open]:!slide-in-from-left-0 data-[state=open]:!slide-in-from-top-0 data-[state=closed]:!zoom-out-100 data-[state=open]:!zoom-in-100"
    {@attach focusOnOpen}
    {@attach stepBack}
    {@attach stepForward}
  >
    <Dialog.Title class="sr-only">Image viewer</Dialog.Title>

    <div
      class="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+1rem)]"
    >
      <p class="text-muted-foreground text-sm tabular-nums">{counterLabel}</p>
      <Button
        variant="secondary"
        size="icon"
        class="size-10 rounded-full shadow-md"
        aria-label="Close image viewer"
        onclick={() => (open = false)}
      >
        <X class="size-5" />
      </Button>
    </div>

    <div
      class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden [touch-action:pan-y_pinch-zoom]"
      aria-busy={isLoading}
      {@attach flick.attachment}
    >
      <button
        type="button"
        aria-hidden="true"
        tabindex="-1"
        class="absolute inset-0 cursor-default"
        onclick={() => (open = false)}
      ></button>

      {#if isLoading && isSlow}
        <LoaderCircle
          aria-hidden="true"
          class="text-muted-foreground pointer-events-none absolute size-8 animate-spin"
        />
      {/if}

      {#if activeImage !== undefined}
        <div
          class="pointer-events-none flex h-full w-full items-center justify-center px-4 py-2 duration-200 ease-out {flick.isDragging
            ? ''
            : 'transition-transform'}"
          style:transform={dragTransform}
        >
          <img
            src={activeImage.url}
            alt={activeImage.alt}
            draggable="false"
            decoding="async"
            class="pointer-events-auto max-h-full max-w-full select-none object-contain transition-opacity duration-150"
            class:opacity-0={isLoading}
            {@attach trackLoad}
            {@attach growFromOrigin}
          >
        </div>
      {/if}

      {#if canStep(-1)}
        <Button
          variant="secondary"
          size="icon"
          class="absolute left-3 top-1/2 size-10 -translate-y-1/2 rounded-full shadow-md"
          aria-label="Previous image"
          onclick={() => step(-1)}
        >
          <ChevronLeft class="size-5" />
        </Button>
      {/if}

      {#if canStep(1)}
        <Button
          variant="secondary"
          size="icon"
          class="absolute right-3 top-1/2 size-10 -translate-y-1/2 rounded-full shadow-md"
          aria-label="Next image"
          onclick={() => step(1)}
        >
          <ChevronRight class="size-5" />
        </Button>
      {/if}
    </div>

    <div
      class="flex shrink-0 flex-col items-center gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3"
    >
      {#if activeImage?.alt}
        <p
          aria-hidden="true"
          class="text-muted-foreground line-clamp-2 max-w-2xl text-center text-sm"
        >
          {activeImage.alt}
        </p>
      {/if}

      {#if images.length > 1}
        <Filmstrip {images} activeIndex={index} onSelect={(picked) => (index = picked)} />
      {/if}
    </div>
  </Dialog.Content>
</Dialog.Root>
