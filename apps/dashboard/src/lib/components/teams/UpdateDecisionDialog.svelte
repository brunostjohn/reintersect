<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    showResolutionNote?: boolean;
    onConfirm: (resolutionNote: JSONContent | null) => void | Promise<void>;
  }

  let { open = $bindable(), showResolutionNote = true, onConfirm }: Props = $props();

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Anything to clarify? (optional)",
    autofocus: true,
    allowUploads: false,
    onSend: () => void handleConfirm(),
  });

  const handleConfirm = () => {
    const resolutionNote =
      showResolutionNote && getDocStatus(tiptap.editor.state.doc).ready
        ? trimJsonContent(tiptap.getJSON())
        : null;

    void onConfirm(resolutionNote);
    tiptap.clear();
  };
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content class="sm:max-w-lg">
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Update this decision?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        New replies since the last run will be included. The current decision stays until a new one
        is composed.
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
      <ResponsiveDialog.Cancel>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action onclick={handleConfirm}>Update decision</ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
