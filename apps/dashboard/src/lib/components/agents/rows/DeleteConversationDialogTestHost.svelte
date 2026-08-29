<script lang="ts">
  import DeleteConversationDialog from "./DeleteConversationDialog.svelte";

  interface Props {
    conversationId: string;
    onDeleted?: () => void;
    onOpenChange: (open: boolean) => void;
  }

  const { conversationId, onDeleted, onOpenChange }: Props = $props();

  let open = $state(true);

  $effect(() => {
    onOpenChange(open);
  });
</script>

<DeleteConversationDialog {conversationId} bind:open {onDeleted} />
