<script module lang="ts">
  import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferenceChipPlayground from "./ReferenceChipPlayground.svelte";
  import { failedWebDetails, readyWebDetails, STORY_SOURCES } from "./referenceChipStoryFixtures";
  import WebSearchSources from "./WebSearchSources.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Parts/Web search sources",
    component: WebSearchSources,
  });

  const sourceOf = (target: ExternalReferenceTarget) =>
    STORY_SOURCES.find(({ url }) => url === target.url);

  const ready = (target: ExternalReferenceTarget) => {
    const source = sourceOf(target);

    return source === undefined ? undefined : readyWebDetails(source);
  };

  const failed = (target: ExternalReferenceTarget) => {
    const source = sourceOf(target);

    return source === undefined ? undefined : failedWebDetails(source);
  };
</script>

<Story name="Fetching" asChild>
  <ReferenceChipPlayground>
    <WebSearchSources sources={STORY_SOURCES.slice(0, 3)} />
  </ReferenceChipPlayground>
</Story>

<Story name="Ready" asChild>
  <ReferenceChipPlayground details={ready}>
    <WebSearchSources sources={STORY_SOURCES} />
  </ReferenceChipPlayground>
</Story>

<Story name="Failed crawl" asChild>
  <ReferenceChipPlayground details={failed}>
    <WebSearchSources sources={STORY_SOURCES.slice(3)} />
  </ReferenceChipPlayground>
</Story>

<Story name="Empty" asChild>
  <ReferenceChipPlayground details={ready}>
    <WebSearchSources sources={[]} />
  </ReferenceChipPlayground>
</Story>
