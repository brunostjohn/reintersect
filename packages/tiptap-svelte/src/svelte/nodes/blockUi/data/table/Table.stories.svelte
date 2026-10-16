<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import {
    TABLE_EMPTY,
    TABLE_LINK_FALLBACKS,
    TABLE_LONG_VALUES,
    TABLE_PAGED,
    TABLE_POPULATED,
    TABLE_ROW_MENUS,
    TABLE_SPARSE,
  } from "./tableStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Table",
    component: BlockUiDataStoryHarness,
  });

  const sortByMinutes = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Sort" }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "Minutes open" }));
    await expect(
      canvas.getByRole("button", { name: "Sorted by Minutes open, ascending" }),
    ).toBeVisible();
  };
</script>

<Story name="Populated" args={{ content: TABLE_POPULATED, width: "wide" }} />
<Story name="Stacked at 320" args={{ content: TABLE_POPULATED, width: "narrow" }} />
<Story name="Stacked, sortable" args={{ content: TABLE_POPULATED, width: "narrow" }} />
<Story
  name="Stacked, sorted by the menu"
  args={{ content: TABLE_POPULATED, width: "narrow" }}
  play={sortByMinutes}
/>
<Story
  name="Stacked with row menus"
  args={{ content: TABLE_ROW_MENUS, width: "narrow", mode: "interactive" }}
/>
<Story name="Stacked, empty cells omitted" args={{ content: TABLE_SPARSE, width: "narrow" }} />
<Story name="Title links at 560" args={{ content: TABLE_LINK_FALLBACKS, width: "regular" }} />
<Story name="Title links at 320" args={{ content: TABLE_LINK_FALLBACKS, width: "narrow" }} />
<Story name="Paged" args={{ content: TABLE_PAGED, width: "wide" }} />
<Story name="Paged, stacked" args={{ content: TABLE_PAGED, width: "narrow" }} />
<Story name="Empty" args={{ content: TABLE_EMPTY }} />
<Story name="Empty, stacked" args={{ content: TABLE_EMPTY, width: "narrow" }} />
<Story name="Long values" args={{ content: TABLE_LONG_VALUES }} />
<Story name="Sparse" args={{ content: TABLE_SPARSE }} />
<Story name="Row menus" args={{ content: TABLE_ROW_MENUS, mode: "interactive", width: "wide" }} />
<Story
  name="Row menus cannot act"
  args={{ content: TABLE_ROW_MENUS, mode: "cannot-act", width: "wide" }}
/>
<Story name="Row menus static" args={{ content: TABLE_ROW_MENUS, mode: "static", width: "wide" }} />
<Story
  name="Row menus, static row"
  args={{ content: TABLE_ROW_MENUS, mode: "interactive", width: "wide", live: false }}
  play={upgradeKeepsGeometry}
/>
<Story
  name="Stacked, static row"
  args={{ content: TABLE_ROW_MENUS, mode: "interactive", width: "narrow", live: false }}
  play={upgradeKeepsGeometry}
/>
<Story name="Dark" args={{ content: TABLE_PAGED, theme: "dark", width: "wide" }} />
<Story
  name="Dark, stacked"
  args={{ content: TABLE_ROW_MENUS, theme: "dark", width: "narrow", mode: "interactive" }}
/>
