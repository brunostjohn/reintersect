<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open?: boolean;
    name: string;
    pending: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(false), name, pending, onConfirm }: Props = $props();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Disconnect {name}?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {name}
        will lose access to your circles and conversations, and the token we stored is deleted. You
        can connect it again at any time.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={pending}>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={pending}
        onclick={onConfirm}
      >
        {#if pending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Disconnect
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
