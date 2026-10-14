<script lang="ts">
  import type { ApiKeyAction, ApiKeyTableRow } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    action: ApiKeyAction;
    apiKey: ApiKeyTableRow;
    open: boolean;
    pending: boolean;
    failed: boolean;
    onconfirm: () => void;
    onClosed: () => void;
  }

  let {
    action,
    apiKey,
    open = $bindable(),
    pending,
    failed,
    onconfirm,
    onClosed,
  }: Props = $props();

  const COPY = {
    revoke: {
      title: m.settings_user_api_keys_revoke_title,
      description: m.settings_user_api_keys_revoke_description,
      confirm: m.settings_user_api_keys_revoke_key,
      error: m.settings_user_api_keys_revoke_error,
    },
    delete: {
      title: m.settings_user_api_keys_delete_title,
      description: m.settings_user_api_keys_delete_description,
      confirm: m.settings_user_api_keys_delete_key,
      error: m.settings_user_api_keys_delete_error,
    },
  } satisfies Record<ApiKeyAction, Record<string, unknown>>;

  const copy = $derived(COPY[action]);

  const setOpen = (next: boolean) => {
    if (!pending) open = next;
  };
</script>

<ResponsiveDialog.Root variant="alert" bind:open={() => open, setOpen}>
  <ResponsiveDialog.Content {onClosed}>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{copy.title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="[overflow-wrap:anywhere]">
        {copy.description({ name: apiKey.name })}
      </ResponsiveDialog.Description>
      {#if failed}
        <p class="text-sm text-destructive" role="alert">{copy.error()}</p>
      {/if}
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={pending}>
        {m.settings_user_api_keys_keep_key()}
      </ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={pending}
        onclick={onconfirm}
      >
        {#if pending}
          <LoaderCircle class="size-4 animate-spin" />
        {/if}
        {copy.confirm()}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
