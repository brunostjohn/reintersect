<script lang="ts">
  import { AlertDialog, buttonVariants } from "@reintersect/ui";

  interface Props {
    open?: boolean;
    name: string;
    onConfirm: () => void;
  }

  let { open = $bindable(false), name, onConfirm }: Props = $props();
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Remove <span class="font-mono">:{name}:</span>?</AlertDialog.Title>
      <AlertDialog.Description>
        It disappears from pickers. Messages and reactions that already use it keep showing it.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action class={buttonVariants({ variant: "destructive" })} onclick={onConfirm}>
        Remove emoji
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
