<script lang="ts">
  import type { ComposerCloseReason } from "./types";
  import { withoutReadOnlyCopies } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import { tick, untrack } from "svelte";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import PostComposerSession from "$lib/components/composer/PostComposerSession.svelte";
  import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useActiveCircle } from "$lib/stores/activeCircle.svelte";

  interface ComposerSessionRef {
    handleCloseRequest: (intent?: "explicit" | "passive") => boolean;
  }

  let open = $state(false);
  let sessionRef = $state<ComposerSessionRef | null>(null);
  let finalizing = false;
  const isPhone = new IsPhone();
  const activeCircle = useActiveCircle();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const connectedQuery = useZeroQuery(() => queries.connect.mine());
  const circles = $derived(
    withoutReadOnlyCopies(circlesQuery.current ?? [], connectedQuery.current ?? []),
  );
  const sessionKey = $derived(
    composerState.source.type === "working" ? "working" : `draft:${composerState.source.draftId}`,
  );

  const finalizeClose = (reason: ComposerCloseReason = "dismissed") => {
    if (reason !== "dismissed") dialogHandoff.settle();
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
</script>

{#if isPhone.current}
  <Drawer.Root
    bind:open={() => open, handleDialogOpenChange}
    handleOnly
    shouldScaleBackground={false}
  >
    <Drawer.Content
      hideHandle
      onClosed={handleClosed}
      onEscapeKeydown={(event) => event.preventDefault()}
      onInteractOutside={(event) => event.preventDefault()}
      class="isolate left-0 top-0 mt-0 h-full max-h-full w-screen overflow-clip overscroll-none rounded-none border-0 p-0 [touch-action:pan-y]"
    >
      <Drawer.Title class="sr-only">{m.common_labels_new_conversation()}</Drawer.Title>
      {#key sessionKey}
        <PostComposerSession
          bind:this={sessionRef}
          source={composerState.source}
          {circles}
          {finalizeClose}
        />
      {/key}
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open={() => open, handleDialogOpenChange}>
    <Dialog.Content
      hideClose
      onClosed={handleClosed}
      onInteractOutside={(event) => {
        event.preventDefault();
        requestClose("passive");
      }}
      class="top-[50%] max-h-[calc(100%-2rem)] w-[min(calc(100vw-2rem),48rem)] max-w-none overflow-visible p-3 sm:rounded-xl"
    >
      <Dialog.Title class="sr-only">{m.common_labels_new_conversation()}</Dialog.Title>
      {#key sessionKey}
        <PostComposerSession
          bind:this={sessionRef}
          source={composerState.source}
          {circles}
          {finalizeClose}
        />
      {/key}
    </Dialog.Content>
  </Dialog.Root>
{/if}
