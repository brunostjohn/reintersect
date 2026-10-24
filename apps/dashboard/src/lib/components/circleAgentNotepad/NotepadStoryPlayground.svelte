<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { openSettingsLink } from "$lib/components/circleAbout/aboutLinks";
  import { useZeroQuery } from "$lib/components/zero";
  import CircleAgentAboutSection from "./CircleAgentAboutSection.svelte";
  import CircleAgentLevelControl from "./CircleAgentLevelControl.svelte";
  import { useCircleAgentAbout } from "./circleAgentAbout.svelte";
  import { STORY_NOTEPAD_CIRCLES } from "./notepadStoryFixtures";
  import { useSubscriptionGap } from "./subscriptionGap.svelte";

  interface Props {
    view: "level" | "about";
    canManage?: boolean;
  }

  const { view, canManage = true }: Props = $props();

  const teamQuery = useZeroQuery(() =>
    queries.circles.thisCircle({ circleSlug: STORY_NOTEPAD_CIRCLES.launch.slug }),
  );
  const team = $derived(teamQuery.current);
  const about = useCircleAgentAbout(() => ({
    teamId: view === "about" ? team?.id : undefined,
    membershipKnown: true,
  }));
  const gap = useSubscriptionGap(() => view === "level");

  const level = $derived(
    team && {
      stored: team.agentLevel ?? null,
      visibility: team.visibility,
      external: team.external,
      connected: team.connectPeer !== undefined,
    },
  );
</script>

<div
  class="w-[400px] max-w-full rounded-xl border border-border/70 px-4 py-4"
  data-notepad-story={view}
>
  {#if team && level}
    {#if view === "about"}
      {#if about.settled}
        <CircleAgentAboutSection {about} teamId={team.id} />
      {/if}
    {:else if gap.settled}
      <CircleAgentLevelControl
        teamId={team.id}
        {level}
        canEdit={canManage}
        needsSubscription={gap.missing}
        onSettingsLink={(event) => openSettingsLink(event)}
      />
    {/if}
  {/if}
</div>
