<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { ResponsiveDialog } from "@reintersect/ui";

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

  let submitting = $state(false);

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Anything to clarify? (optional)",
    autofocus: true,
    allowUploads: false,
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

<ResponsiveDialog.Root variant="alert" bind:open onOpenChange={handleOpenChange}>
  <ResponsiveDialog.Content class="sm:max-w-lg">
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>
        {#if intent === "reply_and_resolve"}
          Finish resolving with this reply?
        {:else if intent === "retry"}
          Start a new decision attempt?
        {:else}
          Update this decision?
        {/if}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {#if intent === "reply_and_resolve"}
          {#if blocked}
            Another decision is already in progress. Your reply was sent; wait for that attempt to
            finish, then start again from this reply.
          {:else}
            The reply was sent, but the decision did not start. Try starting it again.
          {/if}
        {:else if intent === "retry"}
          The full conversation will be included in a new attempt.
        {:else}
          New replies since the last run will be included. The current decision stays until a new
          one is composed.
        {/if}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    {#if showResolutionNote}
      <div class="space-y-1.5">
        <Tiptap
          controller={tiptap}
          aria-label="Anything to clarify? (optional)"
          class="max-h-[40vh] w-full min-w-0 overflow-y-auto rounded-lg border border-input px-3 py-2"
          fuckYourPadding
        />
        <p class="text-xs text-muted-foreground">
          A note here helps when the new replies left things unclear. Most re-runs need nothing.
        </p>
      </div>
    {/if}
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={submitting}>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action onclick={handleConfirm} disabled={submitting || blocked}>
        {#if submitting}
          {intent === "update" ? "Updating..." : "Starting..."}
        {:else}
          {intent === "update" ? "Update decision" : "Start again"}
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
