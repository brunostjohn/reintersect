<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import { SELECTS } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/Select",
    component: BlockUiInteractiveStoryHarness,
  });

  const openOptions = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Environment" }));
  };

  const searchFor =
    (query: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Service" }));
      await userEvent.type(await within(document.body).findByRole("combobox"), query);
    };
</script>

<Story name="Interactive" args={{ tree: SELECTS }} />
<Story name="Grouped options open" args={{ tree: SELECTS }} play={openOptions} />
<Story name="Search results" args={{ tree: SELECTS }} play={searchFor("web")} />
<Story name="Search, no matches" args={{ tree: SELECTS, search: "empty" }} play={searchFor("zz")} />
<Story name="Search failed" args={{ tree: SELECTS, search: "failed" }} play={searchFor("api")} />
<Story
  name="Viewer value set"
  args={{ tree: SELECTS, viewerValues: [{ input: "service", value: "worker" }] }}
/>
<Story name="Cannot act" args={{ tree: SELECTS, mode: "cannot-act" }} />
<Story name="Static shows the shared value" args={{ tree: SELECTS, mode: "static" }} />
<Story name="Static row" args={{ tree: SELECTS, live: false }} play={upgradeKeepsGeometry} />
