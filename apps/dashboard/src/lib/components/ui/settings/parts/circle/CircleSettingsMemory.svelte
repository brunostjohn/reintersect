<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
  title={m.common_labels_memory()}
  description={m.settings_circle_memory_description({ nounPlural: agentNoun.lowerPlural })}
>
  <MemoryProfileCard
    memoryScope="circle"
    {teamId}
    heading={m.settings_circle_memory_heading({ nounPlural: agentNoun.lowerPlural })}
    blurb={m.settings_circle_memory_blurb()}
  />
</CircleSettingsPage>
