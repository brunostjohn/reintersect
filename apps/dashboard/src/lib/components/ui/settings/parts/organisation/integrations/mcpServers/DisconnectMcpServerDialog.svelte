<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    open?: boolean;
    name: string;
    onConfirm: () => void;
  }

  let { open = $bindable(false), name, onConfirm }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.mcp_connectors_disconnect_title({ name })}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {m.mcp_connectors_disconnect_description({ name, nounTitlePlural: agentNoun.titlePlural })}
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
