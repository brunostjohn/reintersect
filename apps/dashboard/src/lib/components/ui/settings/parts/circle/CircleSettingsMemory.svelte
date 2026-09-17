<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { MemoryProfileCard } from "$lib/components/ui/settings/parts/memory";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const agentNoun = useAgentNoun();
  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));

  const teamId = $derived(circleQuery.current?.id);
</script>

<CircleSettingsPage
  {slug}
  title="Memory"
  description={`Your ${agentNoun.lowerPlural} keep a short summary of this circle, and rewrite it as they learn more.`}
>
  <MemoryProfileCard
    memoryScope="circle"
    {teamId}
    heading={`What your ${agentNoun.lowerPlural} know about this circle`}
    blurb="Drawn from this circle's conversations. Every member of the circle can see it."
  />
</CircleSettingsPage>
