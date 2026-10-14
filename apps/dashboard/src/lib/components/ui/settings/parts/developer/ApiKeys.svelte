<script lang="ts">
  import type { ApiKeyAction, ApiKeyTableRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { SkeletonContext } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { auth as authClient } from "$lib/authClient";
  import ListMessage from "$lib/components/agents/all/ListMessage.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import SettingsListEmpty from "$lib/components/ui/settings/parts/list/SettingsListEmpty.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import ApiKeyActionDialog from "./ApiKeyActionDialog.svelte";
  import ApiKeyRow from "./ApiKeyRow.svelte";
  import ApiKeysListSkeleton from "./ApiKeysListSkeleton.svelte";
  import ApiKeysToolbar from "./ApiKeysToolbar.svelte";
  import { useApiKeyFilters } from "./apiKeyFilters.svelte";
  import {
    countApiKeyRows,
    deriveApiKeyTableRows,
    filterApiKeyRows,
    getNextApiKeyExpiryAt,
    scopeApiKeysToMember,
  } from "./apiKeyTable";
  import CreateApiKeyDialog from "./CreateApiKeyDialog.svelte";

  const MAX_TIMEOUT_MS = 2_147_483_647;

  const auth = useAuthContext();
  const apiKeysQuery = useZeroQuery(() => queries.developer.apiKeys({}));
  const filters = useApiKeyFilters();

  let now = $state(Date.now());
  let target = $state.raw<{ action: ApiKeyAction; apiKey: ApiKeyTableRow }>();
  let dialogOpen = $state(false);
  let revoking = $state(false);
  let actionFailed = $state(false);

  const sources = $derived(scopeApiKeysToMember(apiKeysQuery.current ?? [], auth.memberId));
  const rows = $derived(deriveApiKeyTableRows(sources, now));
  const visibleRows = $derived(filterApiKeyRows(rows, filters.current));
  const counts = $derived(countApiKeyRows(rows));
  const nextExpiryAt = $derived(getNextApiKeyExpiryAt(sources, now));
  const loading = $derived(apiKeysQuery.loading && rows.length === 0);
  const failed = $derived(Boolean(apiKeysQuery.error) && rows.length === 0);

  $effect(() => {
    if (nextExpiryAt === null) return;

    const delay = Math.min(Math.max(nextExpiryAt - now + 1, 0), MAX_TIMEOUT_MS);
    const timeout = window.setTimeout(() => {
      now = Date.now();
    }, delay);

    return () => window.clearTimeout(timeout);
  });

  const closeWith = (message: string) => {
    toast.success(message);
    dialogOpen = false;
  };

  const softDelete = useZeroMutation(() => ({
    mutator: mutators.apiKey.softDelete,
    settlement: "authoritative",
    errorMessage: m.settings_user_api_keys_delete_failed_toast(),
    onMutate: () => {
      actionFailed = false;
    },
    onSuccess: () => closeWith(m.settings_user_api_keys_deleted_toast()),
    onError: () => {
      actionFailed = true;
    },
  }));

  const revoke = async (keyId: string) => {
    revoking = true;
    actionFailed = false;

    const result = await authClient.apiKey.update({ keyId, enabled: false });

    revoking = false;

    if (result.error) {
      actionFailed = true;
      toast.error(m.settings_user_api_keys_revoke_failed_toast());
      return;
    }

    closeWith(m.settings_user_api_keys_revoked_toast());
  };

  const openAction = (action: ApiKeyAction, apiKey: ApiKeyTableRow) => {
    target = { action, apiKey };
    actionFailed = false;
    dialogOpen = true;
  };

  const confirm = () => {
    if (!target) return;
    if (target.action === "revoke") {
      void revoke(target.apiKey.id);
      return;
    }

    void softDelete.mutate({ id: target.apiKey.id });
  };
</script>

<SettingsPageShell
  title={m.settings_user_nav_api_keys()}
  description={m.settings_user_api_keys_description()}
>
  {#snippet actions()}
    <CreateApiKeyDialog />
  {/snippet}

  <div class="flex flex-col gap-3">
    {#if loading || rows.length > 0}
      <ApiKeysToolbar {filters} {counts} visibleCount={loading ? undefined : visibleRows.length} />
    {/if}

    {#if loading}
      <SkeletonContext group="settings-api-keys" timeToShowMs={300}>
        <ApiKeysListSkeleton />
      </SkeletonContext>
    {:else if failed}
      <SettingsListError
        message={m.settings_user_api_keys_load_failed()}
        onretry={() => apiKeysQuery.refetch()}
      />
    {:else if rows.length === 0}
      <SettingsListEmpty
        title={m.settings_user_api_keys_empty_title()}
        body={m.settings_user_api_keys_empty_description()}
      />
    {:else if visibleRows.length === 0}
      <ListMessage
        title={filters.search.active
          ? m.settings_user_api_keys_search_empty({ query: filters.search.term })
          : m.settings_user_api_keys_no_matches_title()}
        action={m.settings_user_api_keys_clear_filters()}
        onaction={filters.clear}
        class="py-12"
      />
    {:else}
      <ul
        class="@container overflow-clip rounded-xl border border-muted-foreground/20"
        aria-label={m.settings_user_nav_api_keys()}
      >
        {#each visibleRows as apiKey, index (apiKey.id)}
          <ApiKeyRow {apiKey} divided={index > 0} onaction={openAction} />
        {/each}
      </ul>
    {/if}
  </div>
</SettingsPageShell>

{#if target}
  <ApiKeyActionDialog
    action={target.action}
    apiKey={target.apiKey}
    bind:open={dialogOpen}
    pending={revoking || softDelete.isPending}
    failed={actionFailed}
    onconfirm={confirm}
    onClosed={() => {
      target = undefined;
    }}
  />
{/if}
