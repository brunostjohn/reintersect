<script lang="ts">
  import type { ExternalReferenceAttrs, ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
  import type {
    ReferencePasteChooseMethod,
    ReferencePasteKeyDownProps,
  } from "./referencePasteItems";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { createMultiHotkeyHandler } from "@tanstack/svelte-hotkeys";
  import { untrack } from "svelte";
  import ReferencePasteChipPreview from "./ReferencePasteChipPreview.svelte";
  import { REFERENCE_PASTE_ITEMS, referencePasteIndexOf } from "./referencePasteItems";

  interface Props {
    attrs: ExternalReferenceAttrs | undefined;
    preferred?: ReferenceDisplay;
    onChoose: (display: ReferenceDisplay, method: ReferencePasteChooseMethod) => void;
    onDismiss: () => void;
  }

  const { attrs, preferred = "chip", onChoose, onDismiss }: Props = $props();

  let activeIndex = $state(untrack(() => referencePasteIndexOf(preferred)));

  const choose = (index: number, method: ReferencePasteChooseMethod) => {
    const item = REFERENCE_PASTE_ITEMS[index];
    if (!item) return;

    onChoose(item.display, method);
  };

  const step = (offset: number) => {
    const count = REFERENCE_PASTE_ITEMS.length;

    activeIndex = (activeIndex + offset + count) % count;
  };

  let hotkeyHandled = false;

  const markHandled = () => {
    hotkeyHandled = true;
  };

  const menuHotkeys = createMultiHotkeyHandler({
    ArrowDown: () => {
      markHandled();
      step(1);
    },
    ArrowUp: () => {
      markHandled();
      step(-1);
    },
    Enter: () => {
      markHandled();
      choose(activeIndex, "keyboard");
    },
    Tab: () => {
      markHandled();
      choose(activeIndex, "keyboard");
    },
    Escape: () => {
      markHandled();
      onDismiss();
    },
  });

  export const highlighted = () => REFERENCE_PASTE_ITEMS[activeIndex]?.display ?? preferred;

  export const onKeyDown = ({ event }: ReferencePasteKeyDownProps) => {
    hotkeyHandled = false;
    menuHotkeys(event);
    return hotkeyHandled;
  };
</script>

<div
  data-vaul-no-drag
  class={cn(COMPACT_MENU_CONTENT_CLASS, "flex w-80 flex-col")}
  role="menu"
  aria-label={m.editor_references_paste_menu_label()}
  data-testid="reference-paste-menu"
>
  {#each REFERENCE_PASTE_ITEMS as item, index (item.display)}
    <button
      type="button"
      role="menuitem"
      data-display={item.display}
      data-highlighted={activeIndex === index ? "" : undefined}
      class={cn(
        "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted/50",
        activeIndex === index && "bg-muted/50",
      )}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => choose(index, "pointer")}
      onpointermove={(event) => {
        if (event.pointerType === "mouse") activeIndex = index;
      }}
    >
      <span class="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        <item.icon class="size-3.5" aria-hidden="true" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-xs leading-5 text-primary">{item.label}</span>
        {#if item.display === "chip" && attrs}
          <ReferencePasteChipPreview {attrs} description={item.description} class="text-[11px]" />
        {:else}
          <span class="block truncate text-[11px] text-muted-foreground">{item.description}</span>
        {/if}
      </span>
    </button>
  {/each}
</div>
