<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { auth as authClient } from "$lib/authClient";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import ApiKeysTable from "./ApiKeysTable.svelte";
  import { scopeApiKeysToMember } from "./apiKeyTable";
  import CreateApiKeyDialog from "./CreateApiKeyDialog.svelte";

  const auth = useAuthContext();
  const apiKeysQuery = useZeroQuery(() => queries.developer.apiKeys({}));
  const apiKeys = $derived(scopeApiKeysToMember(apiKeysQuery.current ?? [], auth.memberId));

  const revokeApiKey = async (keyId: string) => {
    const result = await authClient.apiKey.update({ keyId, enabled: false });
    if (result.error) {
      toast.error(m.settings_user_api_keys_revoke_failed_toast());
      throw result.error;
    }

    toast.success(m.settings_user_api_keys_revoked_toast());
  };
</script>

<SettingPartContainer
  wide
  title={m.settings_user_nav_api_keys()}
  description={m.settings_user_api_keys_description()}
>
  {#snippet actions()}
    <CreateApiKeyDialog />
  {/snippet}

  <ApiKeysTable
    {apiKeys}
    loading={apiKeysQuery.loading}
    refreshing={apiKeysQuery.incompleteWithData}
    error={apiKeysQuery.error}
    onRetry={() => apiKeysQuery.refetch()}
    onRevoke={revokeApiKey}
  />
</SettingPartContainer>
