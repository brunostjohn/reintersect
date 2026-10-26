<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { getContext, tick } from "svelte";
  import { dropdownOrContextMenuContextKey } from "#lib/components/dropdownContextMenu/utils/contextKeys.js";
  import { getContextMenuInvocationState } from "#lib/components/dropdownContextMenu/utils/contextMenuInvocation.js";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import { setActionSheet, useMenuOpenState } from "./actionSheet";

  interface Props {
    children?: Snippet;
    title: string;
    onOpenAutoFocus?: (event: Event) => void;
    onCloseAutoFocus?: (event: Event) => void;
  }

  const { children, title, onOpenAutoFocus, onCloseAutoFocus }: Props = $props();

  const mode = whichOne();
  const menu = useMenuOpenState();
  const invocation = getContextMenuInvocationState();
  const trigger = getContext<{ triggerElement: HTMLButtonElement | null }>(
    dropdownOrContextMenuContextKey,
  );

  let content = $state<HTMLDivElement | null>(null);
  let dismissing = $state(false);
  let actionSelected = $state(false);
  let afterClose = $state<(() => void) | undefined>();

  setActionSheet({
    get closing() {
      return dismissing;
    },
    close: (callback) => {
      afterClose = callback;
      actionSelected = true;
      dismissing = true;
    },
  });

  const open = $derived(
    !dismissing && (mode === "dropdownMenu" ? menu.dropdownOpen : menu.contextMenuOpen),
  );

  const restoreFocus = (event: Event) => {
    if (actionSelected) {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) return;
    }

    event.preventDefault();
    const opener = trigger?.triggerElement ?? invocation.current?.trigger;
    const selected = actionSelected;
    const sheet = content;
    requestAnimationFrame(() => {
      const focused = opener?.ownerDocument.activeElement;
      if (
        selected &&
        focused &&
        focused !== opener?.ownerDocument.body &&
        !sheet?.contains(focused)
      )
        return;

      opener?.focus({ preventScroll: true });
    });
  };
</script>

<Drawer.Root
  {open}
  onOpenChange={(nextOpen) => {
    if (!nextOpen) dismissing = true;
  }}
>
  <Drawer.Content
    bind:ref={content}
    class="max-h-[calc(var(--viewport-height,100dvh)*0.85)] px-2 pb-[max(0.5rem,var(--viewport-safe-bottom,env(safe-area-inset-bottom)))]"
    {onOpenAutoFocus}
    onCloseAutoFocus={restoreFocus}
    onClosed={() => {
      const callback = afterClose;
      if (dismissing) menu.close();
      if (mode === "contextMenu") invocation.clear();
      void tick().then(() => {
        dismissing = false;
        actionSelected = false;
        afterClose = undefined;
        callback?.();
      });
    }}
  >
    <Drawer.Title class="sr-only">{title}</Drawer.Title>
    <Drawer.Description class="sr-only">{m.ui_action_sheet_description()}</Drawer.Description>
    <div class="min-h-0 overflow-y-auto overscroll-contain pt-4">
      {@render children?.()}
    </div>
  </Drawer.Content>
</Drawer.Root>
