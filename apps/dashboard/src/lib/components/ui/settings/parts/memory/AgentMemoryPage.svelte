<script lang="ts">
  import { useAgentNoun } from "$lib/preferences";
  import CodingSessionsCard from "./CodingSessionsCard.svelte";
  import MemoryProfileCard from "./MemoryProfileCard.svelte";

  const agentNoun = useAgentNoun();
</script>

<div class="space-y-10">
  <MemoryProfileCard
    memoryScope="personal"
    heading={`What your ${agentNoun.lowerPlural} know about you`}
    blurb="Drawn from your private conversations. No one else in the workspace can see it."
  />

  <MemoryProfileCard
    memoryScope="workspace"
    heading={`What your ${agentNoun.lowerPlural} know about this workspace`}
    blurb="Drawn from shared conversations. Everyone in the workspace can see it."
  />

  <CodingSessionsCard />
</div>
