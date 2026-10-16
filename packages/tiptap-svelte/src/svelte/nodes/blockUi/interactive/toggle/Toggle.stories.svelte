<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import { TOGGLES } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/Toggle",
    component: BlockUiInteractiveStoryHarness,
  });

  const switchOff = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("switch", { name: "Promote automatically after the canary" }),
    );
  };
</script>

<Story name="Interactive" args={{ tree: TOGGLES }} />
<Story
  name="Viewer value set"
  args={{ tree: TOGGLES, viewerValues: [{ input: "notify", value: true }] }}
/>
<Story name="Change failed" args={{ tree: TOGGLES, dispatch: "failed" }} play={switchOff} />
<Story name="Cannot act" args={{ tree: TOGGLES, mode: "cannot-act" }} />
<Story name="Static hides toggles" args={{ tree: TOGGLES, mode: "static" }} />
<Story name="Narrow" args={{ tree: TOGGLES, width: "narrow" }} />
