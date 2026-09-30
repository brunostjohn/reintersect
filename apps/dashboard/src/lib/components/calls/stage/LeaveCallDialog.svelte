<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";

  interface Props {
    open?: boolean;
    onLeave: () => void;
    onStay?: () => void;
  }

  let { open = $bindable(false), onLeave, onStay }: Props = $props();
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content class="max-w-md">
    <AlertDialog.Header>
      <AlertDialog.Title>{m.calls_stage_leave_dialog_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.calls_stage_leave_dialog_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={onStay}>{m.calls_stage_leave_dialog_stay()}</AlertDialog.Cancel>
      <AlertDialog.Action class={buttonVariants({ variant: "destructive" })} onclick={onLeave}>
        {m.calls_stage_leave()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
