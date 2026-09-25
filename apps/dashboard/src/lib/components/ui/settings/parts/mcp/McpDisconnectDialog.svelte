<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    name: string;
    pending: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(), name, pending, onConfirm }: Props = $props();
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title
        >{m.settings_user_mcp_disconnect_title({ name })}</ResponsiveDialog.Title
      >
      <ResponsiveDialog.Description>
        {m.settings_user_mcp_disconnect_description({ name })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={pending}
        >{m.common_actions_cancel()}</ResponsiveDialog.Cancel
      >
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={pending}
        onclick={onConfirm}
      >
        {#if pending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.common_actions_disconnect()}
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
