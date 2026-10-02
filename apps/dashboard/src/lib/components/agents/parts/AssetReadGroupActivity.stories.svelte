<script module lang="ts">
  import type { AssetReadGroupItem } from "./assetReadGroups";
  import type { ChainPart, IndexedChainPart } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AssetReadGroupActivity from "./AssetReadGroupActivity.svelte";
  import { renderAssetPageFixture, viewAssetFixture } from "./assetReadFixtures";
  import { groupAssetReads } from "./assetReadGroups";
  import ChainItemDetailPlayground from "./ChainItemDetailPlayground.svelte";
  import { groupCodingChainParts } from "./chainGroups";
  import { previewOf } from "./chainPreviewFixtures";
  import { groupHeadedReasoning } from "./reasoningGroups";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Asset read group",
    component: AssetReadGroupActivity,
  });

  const indexed = (parts: ReadonlyArray<ChainPart>): IndexedChainPart[] =>
    parts.map((part, partIndex) => ({ part, partIndex }));

  const groupOf = (parts: ReadonlyArray<ChainPart>): AssetReadGroupItem["parts"] => {
    const [row] = groupAssetReads(groupHeadedReasoning(groupCodingChainParts(indexed(parts))));

    if (row?.kind !== "assetReads") throw new Error("the fixture must fold into one group");

    return row.parts;
  };

  const pages = (from: number, to: number) => ({ kind: "page" as const, from, to });

  const GROWING = groupOf([
    viewAssetFixture({ assetId: "story", range: pages(1, 2) }),
    renderAssetPageFixture("story", 3),
    viewAssetFixture({ assetId: "story", state: "input-available" }),
  ]);

  const SETTLED_READS = [
    viewAssetFixture({ assetId: "story", delivery: "outline" }),
    viewAssetFixture({ assetId: "story", range: pages(1, 4) }),
    viewAssetFixture({ assetId: "story", range: pages(9, 11) }),
    renderAssetPageFixture("story", 12),
  ];

  const SETTLED = groupOf(SETTLED_READS);
  const SETTLED_PREVIEWS = groupOf(SETTLED_READS.map((part) => previewOf(part)));

  const GROUP_DISCLOSURE_KEY = "assetReads-story";

  const MIXED = groupOf([
    viewAssetFixture({ assetId: "story", range: pages(1, 1) }),
    viewAssetFixture({ assetId: "story", range: { kind: "section", from: 2, to: 2 } }),
  ]);

  const moments = (from: number, to: number) => ({ kind: "segment" as const, from, to });

  const SEGMENTS = groupOf([
    viewAssetFixture({ assetId: "video", fileName: "standup.mp4", range: moments(1, 2) }),
    viewAssetFixture({ assetId: "video", fileName: "standup.mp4", range: moments(5, 6) }),
  ]);

  const REPEATED = groupOf([
    viewAssetFixture({ assetId: "story", delivery: "text" }),
    viewAssetFixture({ assetId: "story", delivery: "text" }),
    viewAssetFixture({ assetId: "story", delivery: "text" }),
  ]);
</script>

{#snippet frame(parts: AssetReadGroupItem["parts"], live: boolean)}
  <div class="bg-background mx-auto max-w-xl p-4">
    <AssetReadGroupActivity {parts} isLast shimmer={false} {live} />
  </div>
{/snippet}

<Story name="Growing" asChild>{@render frame(GROWING, true)}</Story>

<Story name="Settled" asChild>{@render frame(SETTLED, false)}</Story>

<Story name="MixedKinds" asChild>{@render frame(MIXED, false)}</Story>

<Story name="Segments" asChild>{@render frame(SEGMENTS, false)}</Story>

<Story name="RepeatedWholeFile" asChild>{@render frame(REPEATED, false)}</Story>

<Story name="PreviewCollapsed" asChild>{@render frame(SETTLED_PREVIEWS, false)}</Story>

<Story name="PreviewExpanded" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <ChainItemDetailPlayground openKey={GROUP_DISCLOSURE_KEY}>
      <AssetReadGroupActivity
        parts={SETTLED_PREVIEWS}
        isLast
        shimmer={false}
        live={false}
        disclosureKey={GROUP_DISCLOSURE_KEY}
      />
    </ChainItemDetailPlayground>
  </div>
</Story>
