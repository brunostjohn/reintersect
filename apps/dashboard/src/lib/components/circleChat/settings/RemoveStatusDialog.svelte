<script lang="ts">
  import type { CircleStatusSource } from "./statusSet";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog } from "@reintersect/ui";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";

  interface Props {
    open: boolean;
    status: CircleStatusSource | null;
    onconfirm: (status: CircleStatusSource) => void;
  }

  let { open = $bindable(), status, onconfirm }: Props = $props();

  const confirm = () => {
    open = false;

    if (status !== null) onconfirm(status);
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    {#if status}
      <AlertDialog.Header>
        <AlertDialog.Title>
          {m.circle_chat_settings_remove_title({ label: status.label })}
        </AlertDialog.Title>
        <AlertDialog.Description>
          {m.circle_chat_settings_remove_description({ phase: phaseLabel(status.phase) })}
        </AlertDialog.Description>
      </AlertDialog.Header>
      <AlertDialog.Footer>
        <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
        <AlertDialog.Action
          class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          onclick={confirm}
        >
          {m.circle_chat_settings_remove_action()}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    {/if}
  </AlertDialog.Content>
</AlertDialog.Root>
