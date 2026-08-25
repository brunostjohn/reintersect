<script lang="ts">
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
        >Disconnect {providerLabel} from this workspace?</ResponsiveDialog.Title
      >
      <ResponsiveDialog.Description>
        {agentNoun.titlePlural}
        and workspace features lose {providerLabel} access for everyone, and the stored credentials
        are deleted. Personal {providerLabel} connectors aren't affected.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        onclick={onConfirm}
      >
        Disconnect
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
