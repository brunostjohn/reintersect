<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { useAgentNoun } from "$lib/preferences";
  import CodingSessionsCard from "./CodingSessionsCard.svelte";
  import MemoryProfileCard from "./MemoryProfileCard.svelte";

  const agentNoun = useAgentNoun();
</script>

<div class="space-y-10">
  <MemoryProfileCard
    memoryScope="personal"
    heading={m.settings_agents_memory_personal_heading({ nounPlural: agentNoun.lowerPlural })}
    blurb={m.settings_agents_memory_personal_blurb()}
  />

  <MemoryProfileCard
    memoryScope="workspace"
    heading={m.settings_agents_memory_workspace_heading({ nounPlural: agentNoun.lowerPlural })}
    blurb={m.settings_agents_memory_workspace_blurb()}
  />

  <CodingSessionsCard />
</div>
