<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";
  import CirclePrefetches from "$lib/prefetches/CirclePrefetches.svelte";
  import NotificationsPrefetch from "$lib/prefetches/NotificationsPrefetch.svelte";
  import PendingInvitationsPrefetch from "$lib/prefetches/PendingInvitationsPrefetch.svelte";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";

  const orgPermissions = useOrgPermissions();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const peopleQuery = useZeroQuery(() => queries.people.myPeople());

  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<NotificationsPrefetch />

{#each circlesQuery.current ?? [] as { id, team } (id)}
  {#if team}
    <CirclePrefetches slug={team.slug} teamId={team.id} />
  {/if}
{/each}

{#each peopleQuery.current ?? [] as person (person.id)}
  <PersonPrefetches id={person.id} />
{/each}

{#if isAdminOrOwner}
  <PendingInvitationsPrefetch />
{/if}
