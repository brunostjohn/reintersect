<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MdxAssetRef from "./MdxAssetRef.svelte";
  import MdxAssetRefPlayground from "./MdxAssetRefPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/AssetRef",
    component: MdxAssetRef,
  });
</script>

<Story name="InContext" asChild>
  <MdxAssetRefPlayground source="attached" attributes={{ assetId: "file-story" }} />
</Story>

<Story name="ViaZeroQuery" asChild>
  <MdxAssetRefPlayground
    source="synced"
    attributes={{ assetId: "file-story", label: "Annual plan tab" }}
  />
</Story>

<Story name="WithPage" asChild>
  <MdxAssetRefPlayground
    source="attached"
    attributes={{ assetId: "file-story", page: "7", label: "Churn by cohort" }}
  />
</Story>

<Story name="VideoMoment" asChild>
  <MdxAssetRefPlayground
    source="video"
    attributes={{ assetId: "file-story-video", time: "83", label: "Pricing change" }}
  />
</Story>

<Story name="Unresolved" asChild>
  <MdxAssetRefPlayground
    source="missing"
    attributes={{ assetId: "file-gone", label: "Retention memo" }}
  />
</Story>

<Story name="Loading" asChild>
  <MdxAssetRefPlayground
    source="loading"
    attributes={{ assetId: "file-story", label: "Pricing model" }}
  />
</Story>
