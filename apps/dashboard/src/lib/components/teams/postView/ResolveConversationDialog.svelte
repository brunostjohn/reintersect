<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, Dialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "$lib/components/zero";
  import { useStartPostDecision } from "$lib/hooks";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    open: boolean;
    postId: string;
  }

  let { open = $bindable(), postId }: Props = $props();

  const z = useZero();
  const startDecision = useStartPostDecision();

  let submitting = $state(false);

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Anything to clarify?",
    autofocus: true,
  });

  const createClosingReply = async () => {
    const createdAt = Date.now();
    const replyId = createId();
    const content = trimJsonContent(tiptap.getJSON());
    const { client, server } = z.mutate(
      mutators.comment.create({
        content,
        postId,
        id: replyId,
        createdAt,
        eventId: createUlid(createdAt),
        threadSubscriberId: createId(),
        postSubscriberId: createId(),
      }),
    );
    const serverResult = server.catch((error) => ({ type: "error" as const, error }));
    const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

    if (optimistic.type === "error") {
      void serverResult;
      standardErrorHandler("Failed to send the closing reply", optimistic.error);
      return null;
    }

    void serverResult.then((result) => {
      if (result.type === "error") {
        standardErrorHandler("Failed to send the closing reply", result.error);
      }
    });

    return replyId;
  };

  const handleResolve = async () => {
    if (submitting) return;

    submitting = true;
    const hasNote = getDocStatus(tiptap.editor.state.doc).ready;
    const anchorReplyId = hasNote ? await createClosingReply() : null;

    if (hasNote && anchorReplyId === null) {
      submitting = false;
      return;
    }

    const started = await startDecision({ postId, anchorReplyId });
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
    class="w-[min(calc(100vw-2rem),40rem)] max-w-none gap-4 p-5 sm:rounded-xl"
  >
    <Dialog.Header class="space-y-1.5 pr-8">
      <Dialog.Title class="text-base">Resolve this conversation?</Dialog.Title>
      <Dialog.Description class="text-sm">
        The decision will be recorded along with the
        <strong class="font-medium text-foreground">tradeoffs</strong>,
        <strong class="font-medium text-foreground">constraints</strong>
        and
        <strong class="font-medium text-foreground">goal</strong>, so it can inform future
        decisions.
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
