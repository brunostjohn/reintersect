<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MdxVideoMoment from "./MdxVideoMoment.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/VideoMoment",
    component: MdxVideoMoment,
  });
</script>

{#snippet sentence(props: Record<string, unknown>)}
  <p class="bg-background text-foreground mx-auto max-w-2xl rounded-xl p-4 text-sm">
    The pricing change is announced at <MdxVideoMoment {props} /> in the walkthrough.
  </p>
{/snippet}

<Story name="Populated" asChild>
  {@render sentence({ assetId: "upload-ready", time: "83", label: "pricing" })}
</Story>

<Story name="Without label" asChild>
  {@render sentence({ assetId: "upload-ready", time: 3725 })}
</Story>

<Story name="Error (negative time)" asChild>
  {@render sentence({ assetId: "upload-ready", time: "-4" })}
</Story>

<Story name="Empty (missing id)" asChild>{@render sentence({ time: "83" })}</Story>
