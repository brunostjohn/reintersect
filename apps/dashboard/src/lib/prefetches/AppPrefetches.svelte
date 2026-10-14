<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { buildBannerPictureSources } from "$lib/attachments/imageSources";
  import { sidebarCircles } from "$lib/components/circlesAll/circleRanking";
  import { useCircleSignals } from "$lib/components/circlesAll/circleSignals.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag, useOrgPermissions } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useStartupIdle } from "$lib/hooks/useStartupIdle.svelte";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import AgentPrefetches from "$lib/prefetches/AgentPrefetches.svelte";
  import CircleFeedPrefetch from "$lib/prefetches/CircleFeedPrefetch.svelte";
  import CirclePrefetches from "$lib/prefetches/CirclePrefetches.svelte";
  import HomePrefetch from "$lib/prefetches/HomePrefetch.svelte";
  import PendingInvitationsPrefetch from "$lib/prefetches/PendingInvitationsPrefetch.svelte";

  const orgPermissions = useOrgPermissions();
  const circles = useZeroQuery(() => queries.circles.myCircles());
  const signals = useCircleSignals();
  const lists = useCircleLists();
  const startupIdle = useStartupIdle();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const chatFlag = useCircleChatFlag();

  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const chatOn = $derived(chatFlag.flagValue === true);
  const isChatCircle = (team: { readonly kind?: string; readonly external: boolean }) =>
    chatOn && team.kind === "chat" && !team.external;
  const sidebarChatCircles = $derived.by(() => {
    if (!chatOn) return [];

    const { pinned, active } = sidebarCircles({
      signals: signals.signals,
      now: signals.now,
      currentTeamId: undefined,
      activeHidden: lists.activeHidden,
    });

    return Array.filter([...pinned, ...active], ({ team }) => isChatCircle(team));
  });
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

{#if startupIdle.current && chatFlag.resolved && circles.complete && !circles.stale}
  {#each circles.current ?? [] as { id, team } (id)}
    {#if team && !isChatCircle(team)}
      <CircleFeedPrefetch teamId={team.id} />
    {/if}
  {/each}
  {#each sidebarChatCircles as { team } (team.id)}
    <CirclePrefetches slug={team.slug} teamId={team.id} chat />
  {/each}
{/if}

{#if startupIdle.current && chatOn}
  <HomePrefetch />
{/if}

{#if agentsFlag.flagValue}
  <AgentPrefetches />
{/if}

{#if startupIdle.current && isAdminOrOwner}
  <PendingInvitationsPrefetch />
{/if}
