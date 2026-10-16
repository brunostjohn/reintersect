<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import {
    MENU,
    ONE_ITEM_MENU,
  } from "#svelte/nodes/blockUi/interactive/stories/storyActionTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/Menu",
    component: BlockUiInteractiveStoryHarness,
  });

  const openMenu = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Incident actions" }));
  };

  const choose =
    (name: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await openMenu({ canvasElement });
      await userEvent.click(await within(document.body).findByRole("menuitem", { name }));
    };
</script>

<Story name="Interactive" args={{ tree: MENU }} />
<Story name="Open" args={{ tree: MENU }} play={openMenu} />
<Story name="Destructive confirm" args={{ tree: MENU }} play={choose("Resolve incident")} />
<Story
  name="Copy shows a check on the trigger"
  args={{ tree: MENU }}
  play={choose("Copy incident id")}
/>
<Story
  name="Dispatch failed"
  args={{ tree: MENU, dispatch: "failed" }}
  play={choose("Acknowledge")}
/>
<Story name="One item renders as a button" args={{ tree: ONE_ITEM_MENU }} />
<Story name="Cannot act" args={{ tree: MENU, mode: "cannot-act" }} play={openMenu} />
<Story name="Static hides menus" args={{ tree: MENU, mode: "static" }} />
<Story name="Static row" args={{ tree: MENU, live: false }} play={upgradeKeepsGeometry} />
