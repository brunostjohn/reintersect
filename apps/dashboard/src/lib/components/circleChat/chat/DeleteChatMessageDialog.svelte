<script lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog } from "@reintersect/ui";
  import { useRowSync } from "$lib/components/zero";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    open: boolean;
    row: ChatMessageRow;
  }

  let { open = $bindable(), row }: Props = $props();

  const rowSync = useRowSync();
  const { surface } = useChatInteraction();

  const deleteMessage = surface.useDelete({
    onDeleted: (id) => {
      editDrafts.cancel(surface.editKey(id));
      rowSync?.remove([id]);
      open = false;
    },
  });

  const description = $derived(surface.deleteDescription(row));

  const handleDelete = () => {
    if (deleteMessage.isPendingFor(row.messageId)) return;

    deleteMessage.remove(row.messageId);
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content escapeKeydownBehavior={deleteMessage.pending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.circle_chat_stream_delete_title()}</AlertDialog.Title>
      <AlertDialog.Description>{description}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleteMessage.pending}>
        {m.common_actions_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        disabled={deleteMessage.pending}
        onclick={handleDelete}
      >
        {m.common_actions_delete()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
