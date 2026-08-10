<script lang="ts">
  import { useOrgPermissions } from "$lib/hooks";
  import NotificationsPrefetch from "$lib/prefetches/NotificationsPrefetch.svelte";
  import PendingInvitationsPrefetch from "$lib/prefetches/PendingInvitationsPrefetch.svelte";

  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<NotificationsPrefetch />

{#if isAdminOrOwner}
  <PendingInvitationsPrefetch />
{/if}
