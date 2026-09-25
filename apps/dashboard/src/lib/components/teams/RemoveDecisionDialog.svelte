<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    removing: boolean;
    cancelsUpdate?: boolean;
    onConfirm: () => void | Promise<void>;
  }

  let { open = $bindable(), removing, cancelsUpdate = false, onConfirm }: Props = $props();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.circles_remove_decision_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {#if cancelsUpdate}
          {m.circles_remove_decision_cancels_update()}
        {:else}
          {m.circles_remove_decision_description()}
        {/if}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={removing}
        >{m.common_actions_cancel()}</ResponsiveDialog.Cancel
      >
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={removing}
        onclick={onConfirm}
      >
        {m.circles_remove_decision_action()}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
