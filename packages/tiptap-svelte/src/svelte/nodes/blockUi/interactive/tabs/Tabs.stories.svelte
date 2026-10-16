<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import {
    TABS,
    TABS_OVERFLOW,
  } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/Tabs",
    component: BlockUiInteractiveStoryHarness,
  });

  const openReview = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("tab", { name: "Review" }));
  };

  const focusNextTab = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("tab", { name: /Checks/u }));
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(canvas.getByRole("tab", { name: /Files/u })).toHaveFocus());
  };

  const pickFromMore = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /more tab/u }));
    await userEvent.click(
      await within(document.body).findByRole("menuitem", { name: /Deployments/u }),
    );
    await waitFor(() =>
      expect(canvas.getByRole("tab", { name: /Deployments/u })).toHaveAttribute(
        "data-state",
        "active",
      ),
    );
  };
</script>

<Story name="Interactive" args={{ tree: TABS }} />
<Story name="Second tab" args={{ tree: TABS }} play={openReview} />
<Story name="Focus ring stays whole" args={{ tree: TABS }} play={focusNextTab} />
<Story name="Overflow moves tabs into More" args={{ tree: TABS_OVERFLOW }} />
<Story name="Overflow, narrow" args={{ tree: TABS_OVERFLOW, width: "tiny" }} />
<Story
  name="Picking from More keeps the tab visible"
  args={{ tree: TABS_OVERFLOW, width: "narrow" }}
  play={pickFromMore}
/>
<Story name="Cannot act still switches tabs" args={{ tree: TABS, mode: "cannot-act" }} />
<Story name="Static stacks tabs under headings" args={{ tree: TABS, mode: "static" }} />
<Story name="Narrow" args={{ tree: TABS, width: "narrow" }} />
<Story
  name="Overflow, static row"
  args={{ tree: TABS_OVERFLOW, live: false }}
  play={upgradeKeepsGeometry}
/>
<Story
  name="Overflow, narrow, static row"
  args={{ tree: TABS_OVERFLOW, width: "tiny", live: false }}
  play={upgradeKeepsGeometry}
/>
