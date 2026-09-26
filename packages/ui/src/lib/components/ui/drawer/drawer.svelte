<script lang="ts">
  import { setContext, untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { Drawer as DrawerPrimitive } from "vaul-svelte";
  import {
    DRAWER_FOCUS_CONTEXT_KEY,
    type DrawerFocusContext,
  } from "#lib/components/ui/drawer/constants.js";
  import { isPointerDown, trackPointer } from "#lib/components/ui/drawer/pointerState.js";
  import { VIEWPORT_FRAME_TRANSITION_MS, ViewportFrame } from "#lib/hooks/viewport-frame.svelte.js";

  let {
    shouldScaleBackground = true,
    noBodyStyles = true,
    repositionInputs = false,
    open = $bindable(false),
    activeSnapPoint = $bindable(null),
    ...restProps
  }: DrawerPrimitive.RootProps = $props();

  // i18n-ignore: DOM selector
  const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
  const frame = new ViewportFrame();
  const displaced: { editor: HTMLElement | null; keyboard: boolean } = {
    editor: null,
    keyboard: false,
  };
  let restoringEditor = $state(false);
  let restoringKeyboard = $state(false);
  let awaitingKeyboard = $state(false);
  let mounted = $state(false);

  setContext<DrawerFocusContext>(DRAWER_FOCUS_CONTEXT_KEY, {
    get restoringEditor() {
      return restoringEditor;
    },
    get restoringKeyboard() {
      return restoringKeyboard;
    },
  });

  $effect(trackPointer);

  const restoreEditor = (editor: HTMLElement) => {
    const focus = () => {
      if (editor.isConnected) editor.focus({ preventScroll: true });
    };
    if (!isPointerDown()) {
      queueMicrotask(focus);
      return;
    }

    const listeners = new AbortController();
    const { signal } = listeners;
    const pending = { timer: undefined as ReturnType<typeof setTimeout> | undefined };
    const settle = () => {
      listeners.abort();
      clearTimeout(pending.timer);
      focus();
    };
    const settleAfterGesture = () => {
      pending.timer = setTimeout(settle, 0);
    };
    document.addEventListener("click", settle, { capture: true, once: true, signal });
    document.addEventListener("pointerup", settleAfterGesture, {
      capture: true,
      once: true,
      signal,
    });
    document.addEventListener("pointercancel", settleAfterGesture, {
      capture: true,
      once: true,
      signal,
    });
  };

  $effect(() => {
    if (open) {
      restoringEditor = false;
      restoringKeyboard = false;
      const active = document.activeElement;
      const editor =
        active instanceof HTMLElement && active.matches(EDITABLE_SELECTOR) ? active : null;
      if (editor === null) {
        mounted = true;
        return;
      }

      awaitingKeyboard = untrack(() => frame.keyboardOpen);
      mounted = !awaitingKeyboard;
      editor.blur();
      displaced.editor = editor;
      displaced.keyboard = awaitingKeyboard;
      return;
    }

    awaitingKeyboard = false;
    mounted = false;
    const { editor, keyboard } = displaced;
    displaced.editor = null;
    displaced.keyboard = false;
    if (editor === null) return;

    restoringEditor = true;
    restoringKeyboard = keyboard;
    restoreEditor(editor);
  });

  $effect(() => {
    if (!awaitingKeyboard || frame.keyboardOpen) return;

    const mount = () => {
      awaitingKeyboard = false;
      mounted = true;
    };

    if (prefersReducedMotion.current) {
      mount();
      return;
    }

    const listeners = new AbortController();
    document.body.addEventListener(
      "transitionend",
      (event) => {
        if (event.target === document.body && event.propertyName === "height") mount();
      },
      { signal: listeners.signal },
    );
    const fallback = setTimeout(mount, VIEWPORT_FRAME_TRANSITION_MS * 2);
    return () => {
      listeners.abort();
      clearTimeout(fallback);
    };
  });
</script>

<DrawerPrimitive.Root
  shouldScaleBackground={shouldScaleBackground && !prefersReducedMotion.current}
  {noBodyStyles}
  {repositionInputs}
  bind:open={() => mounted, (value) => (open = value)}
  bind:activeSnapPoint
  {...restProps}
/>
