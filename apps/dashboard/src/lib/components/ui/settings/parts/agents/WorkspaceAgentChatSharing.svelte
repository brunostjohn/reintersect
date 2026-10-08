<script lang="ts">
  import type { AgentChatSharingView } from "./AgentChatSharingSetting.svelte";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { isUnconnectedCircle } from "@reintersect/zero/helpers";
  import { Array } from "effect";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import AgentChatSharingSetting from "./AgentChatSharingSetting.svelte";

  const sharingQuery = useZeroQuery(() => queries.orgs.agentChatAutoShare());
  const circlesQuery = useZeroQuery(() => queries.orgs.agentChatAutoShareCircles());
  const setSharing = useZeroMutation(() => ({
    mutator: mutators.org.setAgentChatAutoShare,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
  }));

  const view = $derived.by<AgentChatSharingView>(() => {
    const organization = sharingQuery.current;

    if (sharingQuery.error || circlesQuery.error) return { status: "failed" };
    if (organization === undefined || circlesQuery.loading) return { status: "loading" };

    const circles = Array.filter(circlesQuery.current, isUnconnectedCircle);
    const target = organization.agentChatAutoShareTeam;
    const selectedId = target && isUnconnectedCircle(target) ? target.id : null;

    return {
      status: "ready",
      circles,
      selectedId,
      paused: organization.agentChatAutoShareTeamId !== null && selectedId === null,
    };
  });

  const retry = () => {
    sharingQuery.refetch();
    circlesQuery.refetch();
  };
</script>

<AgentChatSharingSetting
  {view}
  onChange={(teamId) => void setSharing.mutate({ teamId })}
  onRetry={retry}
/>
