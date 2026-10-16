<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { ResponsiveDialog, useIsPhone } from "@reintersect/ui";

  interface Props {
    open: boolean;
    intent?: "reply_and_resolve" | "retry" | "update";
    initialResolutionNote?: JSONContent | null;
    showResolutionNote?: boolean;
    blocked?: boolean;
    onConfirm: (resolutionNote?: JSONContent) => boolean | undefined | Promise<boolean | undefined>;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    open = $bindable(),
    intent = "update",
    initialResolutionNote = null,
    showResolutionNote = true,
    blocked = false,
    onConfirm,
    onOpenChange,
  }: Props = $props();

  const isPhone = useIsPhone();

  let submitting = $state(false);

  const tiptap = createTiptap({
    type: "resolutionNote",
    placeholder: m.circles_update_decision_note_placeholder(),
    autofocus: true,
    onSend: () => void handleConfirm(),
  });

  const handleOpenChange = (nextOpen: boolean) => {
    tiptap.clear();
    if (nextOpen && initialResolutionNote !== null) tiptap.setContent(initialResolutionNote);
    onOpenChange?.(nextOpen);
  };

  const handleConfirm = async () => {
    if (submitting) return;

    const resolutionNote =
      showResolutionNote && getDocStatus(tiptap.editor.state.doc).ready
        ? trimJsonContent(tiptap.getJSON())
        : undefined;

    submitting = true;
    try {
      const confirmed = await onConfirm(resolutionNote);
      if (confirmed === false) return;

      tiptap.clear();
      open = false;
    } finally {
      submitting = false;
    }
  };
</script>

<ResponsiveDialog.Root
  variant="alert"
  bind:open
  onOpenChange={handleOpenChange}
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content
    class="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-lg"
    drawerClass="max-h-[92dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 p-5 pb-4 text-left">
      <ResponsiveDialog.Title>
        {#if intent === "reply_and_resolve"}
          {m.circles_update_decision_reply_title()}
        {:else if intent === "retry"}
          {m.circles_update_decision_retry_title()}
        {:else}
          {m.circles_update_decision_title()}
        {/if}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {#if intent === "reply_and_resolve"}
          {#if blocked}
            {m.circles_update_decision_reply_blocked()}
          {:else}
            {m.circles_update_decision_reply_failed()}
          {/if}
        {:else if intent === "retry"}
          {m.circles_update_decision_retry_description()}
        {:else}
          {m.circles_update_decision_description()}
        {/if}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    {#if showResolutionNote}
      <div class="flex min-h-0 min-w-0 flex-col px-5">
        <div class="min-h-0 space-y-1.5 overflow-x-hidden overflow-y-auto overscroll-none">
          <Tiptap
            controller={tiptap}
            aria-label={m.circles_update_decision_note_placeholder()}
            class="max-h-[min(30dvh,16rem)] w-full min-w-0 overflow-y-auto overscroll-none rounded-lg border border-input px-3 py-2"
            fuckYourPadding
          />
          <p class="text-xs text-muted-foreground">
            {m.circles_update_decision_note_hint()}
          </p>
        </div>
      </div>
    {/if}
    <ResponsiveDialog.Footer
      class="shrink-0 gap-2 p-5 pt-4"
      drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      {#if !isPhone.current}
        <ResponsiveDialog.Cancel disabled={submitting}
          >{m.common_actions_cancel()}</ResponsiveDialog.Cancel
        >
      {/if}
      <ResponsiveDialog.Action
        class="min-h-11 bg-brand-600 text-white hover:bg-brand-700"
        onclick={handleConfirm}
        disabled={submitting || blocked}
      >
        {#if submitting}
          {intent === "update"
            ? m.circles_update_decision_updating()
            : m.circles_update_decision_starting()}
        {:else}
          {intent === "update"
            ? m.circles_post_actions_update_decision()
            : m.common_actions_start_again()}
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
