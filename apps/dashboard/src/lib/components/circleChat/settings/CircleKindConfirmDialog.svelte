<script lang="ts">
  import type { TeamKind } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    kind: TeamKind;
    circleName: string;
    onconfirm: (kind: TeamKind) => void;
  }

  let { open = $bindable(), kind, circleName, onconfirm }: Props = $props();

  const confirm = () => {
    open = false;
    onconfirm(kind);
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {m.circle_chat_settings_kind_confirm_title({ kind, circle: circleName })}
      </AlertDialog.Title>
      <AlertDialog.Description>
        {m.circle_chat_settings_kind_confirm_description({ kind })}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action onclick={confirm}>
        {m.circle_chat_settings_kind_confirm_action({ kind })}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
