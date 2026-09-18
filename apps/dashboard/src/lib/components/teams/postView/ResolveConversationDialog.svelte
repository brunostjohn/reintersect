<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, Dialog } from "@reintersect/ui";
  import { useStartPostDecision } from "$lib/hooks";

  interface Props {
    open: boolean;
    postId: string;
    teamId: string;
    isUpdate: boolean;
  }

  let { open = $bindable(), postId, teamId, isUpdate }: Props = $props();

  const startDecision = useStartPostDecision();

  let submitting = $state(false);

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Anything to clarify? (optional)",
    autofocus: true,
    allowUploads: false,
    onSend: () => void handleResolve(),
  });

  const handleResolve = async () => {
    if (submitting) return;

    submitting = true;
    const resolutionNote = getDocStatus(tiptap.editor.state.doc).ready
      ? trimJsonContent(tiptap.getJSON())
      : undefined;
    const started = await startDecision({
      postId,
      teamId,
      source: "resolve_dialog",
      isUpdate,
      mode: "resolve",
      resolutionNote,
    });
    submitting = false;

    if (started) {
      tiptap.clear();
      open = false;
    }
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    hideClose
    onOpenAutoFocus={(event) => {
      event.preventDefault();
      tiptap.editor.commands.focus();
    }}
    class="w-[min(calc(100vw-2rem),40rem)] max-w-none gap-4 p-5 sm:rounded-xl"
  >
    <Dialog.Header class="space-y-1.5 pr-8">
      <Dialog.Title class="text-base">Resolve this conversation?</Dialog.Title>
      <Dialog.Description class="text-sm">
        The decision will be recorded along with the tradeoffs, constraints and goal, so it can
        inform future decisions.
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Close
      class="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label="Close"
      disabled={submitting}
    >
      <X class="size-4" />
    </Dialog.Close>
    <div class="space-y-1.5">
      <Tiptap
        controller={tiptap}
        aria-label="Anything to clarify? (optional)"
        class="max-h-[40vh] w-full min-w-0 overflow-y-auto rounded-lg border border-input px-3 py-2"
        fuckYourPadding
      />
      <p class="text-xs text-muted-foreground">
        A note here helps when the conversation left things unclear. Most conversations need
        nothing.
      </p>
    </div>
    <Dialog.Footer class="gap-2">
      <Button variant="ghost" onclick={() => (open = false)} disabled={submitting}>Cancel</Button>
      <Button
        class="bg-brand-600 text-white hover:bg-brand-700"
        onclick={handleResolve}
        disabled={submitting}
        data-testid="resolveConversationSubmit"
      >
        Resolve
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
