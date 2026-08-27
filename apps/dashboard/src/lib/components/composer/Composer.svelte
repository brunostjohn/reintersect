<script lang="ts">
  import { Dialog, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import { onMount, tick, untrack } from "svelte";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import PostComposerSession from "$lib/components/composer/PostComposerSession.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useActiveCircle } from "$lib/stores/activeCircle.svelte";

  const UNZOOMED_SCALE_TOLERANCE = 1.01;

  interface ComposerSessionRef {
    handleCloseRequest: (intent?: "explicit" | "passive") => boolean;
  }

  let open = $state(false);
  let sessionRef = $state<ComposerSessionRef | null>(null);
  let finalizing = false;
  const isPhone = new IsPhone();
  const activeCircle = useActiveCircle();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const sessionKey = $derived(
    composerState.source.type === "working" ? "working" : `draft:${composerState.source.draftId}`,
  );

  const finalizeClose = () => {
    finalizing = true;
    open = false;
    if (composerState.open) composerState.open = false;
    finalizing = false;
  };

  const handleClosed = () => {
    if (open || composerState.open) return;

    composerState.finishWorkingSession();

    const pendingSavedDraftId = composerState.takePendingSavedDraftId();
    if (pendingSavedDraftId !== null) {
      void tick().then(() => composerState.openSavedDraft(pendingSavedDraftId));
    }
  };

  const requestClose = (intent: "explicit" | "passive" = "explicit") => {
    if (!open || finalizing) return;

    if (sessionRef === null || sessionRef.handleCloseRequest(intent)) {
      finalizeClose();
      return;
    }

    composerState.takePendingSavedDraftId();
    if (!composerState.open) composerState.open = true;
  };

  const handleComposerStateChange = (nextOpen: boolean) => {
    if (finalizing) return;

    if (nextOpen) {
      open = true;
      return;
    }

    requestClose("passive");
  };

  $effect(() => {
    const nextOpen = composerState.open;

    untrack(() => handleComposerStateChange(nextOpen));
  });

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      open = true;
      return;
    }

    requestClose();
  };

  createHotkey("Alt+N", () => {
    if (open) {
      composerState.open = false;
      return;
    }

    composerState.openFrom({
      circleId: activeCircle.circleId ?? undefined,
      entrypoint: "keyboard_shortcut",
    });
  });

  let keyboardInset = $state(0);

  const updateKeyboardInset = () => {
    if (!visualViewport || visualViewport.scale > UNZOOMED_SCALE_TOLERANCE) {
      keyboardInset = 0;
      return;
    }

    const { height, offsetTop } = visualViewport;
    keyboardInset = Math.max(0, innerHeight - height - offsetTop);
  };

  onMount(() => {
    updateKeyboardInset();

    const keyboardInsetListeners = new AbortController();
    visualViewport?.addEventListener("resize", updateKeyboardInset, {
      signal: keyboardInsetListeners.signal,
    });
    visualViewport?.addEventListener("scroll", updateKeyboardInset, {
      signal: keyboardInsetListeners.signal,
    });

    return () => {
      keyboardInsetListeners.abort();
    };
  });
</script>

<Dialog.Root bind:open={() => open, handleDialogOpenChange}>
  <Dialog.Content
    hideClose
    onClosed={handleClosed}
    onInteractOutside={(event) => {
      event.preventDefault();
      requestClose("passive");
    }}
    class={isPhone.current
      ? "left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-0 p-0 data-[state=closed]:animate-none data-[state=open]:animate-none data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 data-[state=closed]:slide-out-to-bottom-0 data-[state=open]:slide-in-from-bottom-0"
      : "top-[50%] max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),48rem)] max-w-none overflow-visible p-3 sm:rounded-xl"}
  >
    {#if !isPhone.current}
      <Dialog.Title class="sr-only">New conversation</Dialog.Title>
    {/if}
    {#key sessionKey}
      <PostComposerSession
        bind:this={sessionRef}
        source={composerState.source}
        {keyboardInset}
        circles={circlesQuery.current ?? []}
        {finalizeClose}
      />
    {/key}
  </Dialog.Content>
</Dialog.Root>
