<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Image",
    component: BlockUiDataStoryHarness,
  });

  const SIZES = [
    node("uiImage", {
      assetId: "asset_square",
      alt: "Build graph thumbnail",
      aspect: "1:1",
      size: "thumb",
    }),
    node("uiImage", {
      assetId: "asset_landscape",
      alt: "Dashboard screenshot",
      aspect: "4:3",
      size: "sm",
    }),
    node("uiImage", {
      assetId: "asset_landscape",
      alt: "Release banner",
      aspect: "16:9",
      size: "md",
    }),
    node("uiImage", {
      assetId: "asset_landscape",
      alt: "Full width chart export",
      aspect: "16:9",
      size: "full",
    }),
  ];

  const ASPECTS = [
    node("uiImage", {
      assetId: "asset_portrait",
      alt: "Portrait photo kept at its own ratio",
      aspect: "auto",
      size: "md",
      width: 540,
      height: 960,
    }),
    node("uiImage", {
      assetId: "asset_portrait",
      alt: "Portrait photo cropped square",
      aspect: "1:1",
      size: "sm",
    }),
    node("uiImage", {
      assetId: "asset_landscape",
      decorative: true,
      aspect: "auto",
      size: "md",
      width: 960,
      height: 540,
    }),
  ];

  const EXTREME = [
    node("uiImage", {
      assetId: "asset_sliver",
      alt: "A 4000 by 40 banner clamped to 3:1",
      aspect: "auto",
      size: "sm",
      width: 4000,
      height: 40,
    }),
    node("uiImage", {
      assetId: "asset_sliver",
      alt: "A 4000 by 40 banner at full width",
      aspect: "auto",
      size: "full",
      width: 4000,
      height: 40,
    }),
    node("uiImage", {
      assetId: "asset_tower",
      alt: "A 40 by 4000 strip clamped to 1:2",
      aspect: "auto",
      size: "md",
      width: 40,
      height: 4000,
    }),
    node("uiImage", {
      assetId: "asset_sliver",
      alt: "A sliver as a thumb is always square",
      aspect: "16:9",
      size: "thumb",
    }),
  ];

  const BROKEN = [
    node("uiImage", {
      assetId: "asset_broken",
      alt: "A chart export that failed to load",
      aspect: "16:9",
      size: "md",
    }),
    node("uiImage", {
      assetId: "asset_broken",
      alt: "A thumbnail that failed to load",
      aspect: "1:1",
      size: "thumb",
    }),
  ];

  const UNSIZED = [
    node("uiImage", {
      assetId: "asset_portrait",
      alt: "A portrait with no stored size keeps a reserved 4:3 box",
      aspect: "auto",
      size: "md",
    }),
    node("uiImage", {
      assetId: "asset_landscape",
      alt: "A landscape with no stored size keeps a reserved 4:3 box",
      aspect: "auto",
      size: "full",
    }),
  ];

  const UNAVAILABLE = [
    node("uiImage", {
      assetId: "asset_missing",
      alt: "An image whose asset has not been rehosted",
      aspect: "16:9",
      size: "md",
    }),
  ];
</script>

<Story name="Sizes" args={{ content: SIZES }} />
<Story name="Aspects and decorative" args={{ content: ASPECTS }} />
<Story name="Extreme ratios" args={{ content: EXTREME }} />
<Story name="Extreme ratios, narrow" args={{ content: EXTREME, width: "narrow" }} />
<Story name="Auto without a stored size" args={{ content: UNSIZED }} />
<Story name="Failed to load" args={{ content: BROKEN }} />
<Story name="Unavailable asset" args={{ content: UNAVAILABLE }} />
<Story name="Narrow" args={{ content: SIZES, width: "narrow" }} />
<Story name="Dark" args={{ content: [...SIZES, ...EXTREME], theme: "dark" }} />
