<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_APP_ICON_URL } from "#svelte/nodes/blockUi/frame/storyTree.ts";
  import AppMark from "./AppMark.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Frame/App mark",
    component: AppMark,
  });

  const BROKEN = "data:image/png;base64,broken";
</script>

<Story name="Logo, row" args={{ src: STORY_APP_ICON_URL, size: "row" }} />
<Story name="Logo, label" args={{ src: STORY_APP_ICON_URL, size: "label" }} />
<Story name="Logo, chip" args={{ src: STORY_APP_ICON_URL, size: "chip" }} />
<Story name="No logo, row" args={{ src: undefined, size: "row" }} />
<Story name="No logo, chip" args={{ src: undefined, size: "chip" }} />
<Story name="Broken logo falls back" args={{ src: BROKEN, size: "row" }} />
<Story
  name="Missing renditions fall back to the original"
  args={{ src: STORY_APP_ICON_URL, srcset: `${BROKEN} 64w`, size: "row" }}
/>
<Story name="Inline in text">
  {#snippet template()}
    <p class="text-sm">
      Synced from <AppMark src={STORY_APP_ICON_URL} size="inline" label="Acme Deploys" /> and
      <AppMark src={undefined} size="inline" label="Deploy board" />
      just now.
    </p>
  {/snippet}
</Story>
