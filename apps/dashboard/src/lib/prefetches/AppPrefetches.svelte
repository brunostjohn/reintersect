<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { buildBannerPictureSources } from "$lib/attachments/imageSources";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag, useIdleArmed, useOrgPermissions } from "$lib/hooks";
  import AgentPrefetches from "$lib/prefetches/AgentPrefetches.svelte";
  import CircleFeedPrefetch from "$lib/prefetches/CircleFeedPrefetch.svelte";
  import PendingInvitationsPrefetch from "$lib/prefetches/PendingInvitationsPrefetch.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";

  const orgPermissions = useOrgPermissions();
  const circles = useZeroQuery(() => queries.circles.myCircles());
  const startup = useAppStartup();
  const idle = useIdleArmed();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<svelte:head>
  {#each circles.current ?? [] as { id, team } (id)}
    {#if team}
      {@const picture = buildBannerPictureSources({ image: team.image })}
      {@const source = picture?.sources[0]}
      <link
        rel="preload"
        as="image"
        href={source ? undefined : `https://avatar.vercel.sh/${team.slug}`}
        type={source?.type}
        imagesrcset={source?.srcset}
        imagesizes={picture?.sizes}
        fetchpriority="low"
      >
    {/if}
  {/each}
</svelte:head>

{#if idle.current && !startup?.pending && circles.complete && !circles.stale}
  {#each circles.current ?? [] as { id, team } (id)}
    {#if team}
      <CircleFeedPrefetch teamId={team.id} />
    {/if}
  {/each}
{/if}

{#if agentsFlag.flagValue}
  <AgentPrefetches />
{/if}

{#if isAdminOrOwner}
  <PendingInvitationsPrefetch />
{/if}
