<script module lang="ts">
  import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferenceChipPlayground from "$lib/components/agents/parts/ReferenceChipPlayground.svelte";
  import {
    failedWebDetails,
    readyWebDetails,
    STORY_SOURCES,
  } from "$lib/components/agents/parts/referenceChipStoryFixtures";
  import MdxCite from "./MdxCite.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Cite",
    component: MdxCite,
  });

  const [FORTUNE, , , , UNREACHABLE] = STORY_SOURCES;

  const ready = (target: ExternalReferenceTarget) =>
    FORTUNE && target.url === FORTUNE.url ? readyWebDetails(FORTUNE) : undefined;

  const failed = (target: ExternalReferenceTarget) =>
    UNREACHABLE && target.url === UNREACHABLE.url ? failedWebDetails(UNREACHABLE) : undefined;
</script>

{#snippet sentence(url: string | undefined)}
  <p>Anthropic reached a $965B valuation.<MdxCite props={{ url }} /></p>
{/snippet}

<Story name="Fetching" asChild>
  <ReferenceChipPlayground citations={STORY_SOURCES}>
    {@render sentence(FORTUNE?.url)}
  </ReferenceChipPlayground>
</Story>

<Story name="Ready" asChild>
  <ReferenceChipPlayground details={ready} citations={STORY_SOURCES}>
    {@render sentence(FORTUNE?.url)}
  </ReferenceChipPlayground>
</Story>

<Story name="Failed crawl" asChild>
  <ReferenceChipPlayground details={failed}>
    {@render sentence(UNREACHABLE?.url)}
  </ReferenceChipPlayground>
</Story>

<Story name="Plain link" asChild>
  <ReferenceChipPlayground>
    {@render sentence("https://reader@example.com/private")}
  </ReferenceChipPlayground>
</Story>

<Story name="Blocked link" asChild>
  <ReferenceChipPlayground>
    {@render sentence("http://insecure.example.com/a")}
  </ReferenceChipPlayground>
</Story>

<Story name="Empty" asChild>
  <ReferenceChipPlayground>{@render sentence(undefined)}</ReferenceChipPlayground>
</Story>
