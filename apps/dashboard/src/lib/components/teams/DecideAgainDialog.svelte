<script lang="ts">
  import { AlertDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(), onConfirm }: Props = $props();
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Resolve again?</AlertDialog.Title>
      <AlertDialog.Description>
        The current decision will be replaced with a new one written from the conversation as it
        stands now. This cannot be undone.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action onclick={onConfirm}>Resolve again</AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
