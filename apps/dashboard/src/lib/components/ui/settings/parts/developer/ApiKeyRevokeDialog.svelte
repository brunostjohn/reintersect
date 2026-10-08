<script lang="ts">
  import type { ApiKeysTableProps, ApiKeyTableRow } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    apiKey: ApiKeyTableRow;
    onRevoke: NonNullable<ApiKeysTableProps["onRevoke"]>;
    onClosed: () => void;
  }

  const { apiKey, onRevoke, onClosed }: Props = $props();

  let revokeDialogOpen = $state(true);
  let revoking = $state(false);
  let revokeFailed = $state(false);

  const confirmRevoke = async () => {
    if (revoking) return;

    revoking = true;
    revokeFailed = false;

    try {
      await onRevoke(apiKey.id);
      revokeDialogOpen = false;
    } catch {
      revoking = false;
      revokeFailed = true;
    }
  };
</script>

<ResponsiveDialog.Root variant="alert" bind:open={revokeDialogOpen}>
  <ResponsiveDialog.Content {onClosed}>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.settings_user_api_keys_revoke_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="[overflow-wrap:anywhere]">
        {m.settings_user_api_keys_revoke_description({
          name: apiKey.name,
        })}
      </ResponsiveDialog.Description>
      {#if revokeFailed}
        <p class="text-sm text-destructive" role="alert">
          {m.settings_user_api_keys_revoke_error()}
        </p>
      {/if}
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={revoking}
        >{m.settings_user_api_keys_keep_key()}</ResponsiveDialog.Cancel
      >
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={revoking}
        onclick={confirmRevoke}
      >
        {#if revoking}
          <LoaderCircle class="size-4 animate-spin" />
          {m.settings_user_api_keys_revoking()}
        {:else}
          {m.settings_user_api_keys_revoke_key()}
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
