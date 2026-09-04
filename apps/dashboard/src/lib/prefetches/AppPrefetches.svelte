<script lang="ts">
  import { useFeatureFlag, useOrgPermissions } from "$lib/hooks";
  import AgentPrefetches from "$lib/prefetches/AgentPrefetches.svelte";
  import NotificationsPrefetch from "$lib/prefetches/NotificationsPrefetch.svelte";
  import PendingInvitationsPrefetch from "$lib/prefetches/PendingInvitationsPrefetch.svelte";

  const orgPermissions = useOrgPermissions();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<NotificationsPrefetch />

{#if agentsFlag.flagValue}
  <AgentPrefetches />
{/if}

{#if isAdminOrOwner}
  <PendingInvitationsPrefetch />
{/if}
