<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";

  interface Props {
    open?: boolean;
    name: string;
    onConfirm: () => void;
  }

  let { open = $bindable(false), name, onConfirm }: Props = $props();

  const prefix = m.settings_workspace_emoji_remove_title_prefix();
  const suffix = m.settings_workspace_emoji_remove_title_suffix();
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title
        >{prefix} <span class="font-mono">:{name}:</span>{suffix}</AlertDialog.Title
      >
      <AlertDialog.Description>
        {m.settings_workspace_emoji_remove_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action class={buttonVariants({ variant: "destructive" })} onclick={onConfirm}>
        {m.settings_workspace_emoji_remove_confirm()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
