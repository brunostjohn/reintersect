<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PanelTabDragImage from "./PanelTabDragImage.svelte";
  import PanelTabStripPlayground from "./PanelTabStripPlayground.svelte";
  import { STORY_DRAG_IMAGE_TAB } from "./panelStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Tab strip",
    component: PanelTabStripPlayground,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Populated" />
<Story name="Dragging" args={{ dragging: true }} />
<Story asChild name="Drag image">
  <div class="bg-muted/40 p-6 text-foreground">
    <PanelTabDragImage tab={STORY_DRAG_IMAGE_TAB} width={160} />
  </div>
</Story>
<Story name="Connecting" args={{ busy: true }} />
<Story name="Not reorderable" args={{ reorderable: false }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
