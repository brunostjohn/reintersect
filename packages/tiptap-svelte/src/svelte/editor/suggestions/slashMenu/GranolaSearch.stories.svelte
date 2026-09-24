<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import GranolaSearchStoryHarness from "./GranolaSearchStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Granola/Note Search",
    component: GranolaSearchStoryHarness,
  });
</script>

<Story name="Results" args={{ mode: "results" }} />
<Story name="No matches" args={{ mode: "empty" }} />
<Story name="Nothing synced yet" args={{ mode: "noNotes" }} />

<Story
  name="Constrained viewport"
  asChild
  play={async ({ canvasElement }) => {
    const menu = await within(canvasElement).findByRole("menu", { name: "Granola notes" });
    await waitFor(() => {
      const viewport = menu.querySelector<HTMLElement>("[data-scroll-area-viewport]");
      if (!viewport) throw new Error("Missing suggestion scroll viewport");

      expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
      expect(menu.getBoundingClientRect().height).toBeLessThanOrEqual(80);
      expect(menu.getBoundingClientRect().width).toBeLessThanOrEqual(300);
    });
  }}
>
  <div style="--suggestion-available-height: 80px; --suggestion-available-width: 300px">
    <GranolaSearchStoryHarness mode="results" />
  </div>
</Story>
