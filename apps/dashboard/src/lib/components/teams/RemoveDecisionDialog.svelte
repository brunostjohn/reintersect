<script lang="ts">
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
      <ResponsiveDialog.Title>Remove this decision?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {#if cancelsUpdate}
          This also cancels the update in progress. You can resolve the conversation again later.
        {:else}
          You can resolve the conversation again later.
        {/if}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={removing}>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={removing}
        onclick={onConfirm}
      >
        Remove decision
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
