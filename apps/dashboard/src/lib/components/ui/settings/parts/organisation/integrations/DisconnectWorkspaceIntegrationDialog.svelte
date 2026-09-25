<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    open?: boolean;
    providerLabel: string;
    onConfirm: () => void;
  }

  let { open = $bindable(false), providerLabel, onConfirm }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title
        >{m.settings_workspace_integrations_disconnect_title({ providerLabel })}</ResponsiveDialog.Title
      >
      <ResponsiveDialog.Description>
        {m.settings_workspace_integrations_disconnect_description({
          nounTitlePlural: agentNoun.titlePlural,
          providerLabel,
        })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel>{m.common_actions_cancel()}</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        onclick={onConfirm}
      >
        {m.common_actions_disconnect()}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
