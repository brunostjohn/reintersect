<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    open?: boolean;
    toolkitName: string;
    onConfirm: () => void;
  }

  let { open = $bindable(false), toolkitName, onConfirm }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title
        >{m.settings_agents_connectors_remove_title({ toolkit: toolkitName })}</ResponsiveDialog.Title
      >
      <ResponsiveDialog.Description>
        {m.settings_agents_connectors_remove_description({
          nounPlural: agentNoun.lowerPlural,
          toolkit: toolkitName,
        })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel>{m.common_actions_cancel()}</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        onclick={onConfirm}
      >
        {m.common_actions_remove()}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
