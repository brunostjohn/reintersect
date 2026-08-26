<script lang="ts">
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    removing: boolean;
    onConfirm: () => void | Promise<void>;
  }

  let { open = $bindable(), removing, onConfirm }: Props = $props();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Remove this decision?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        You can resolve the conversation again later.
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
