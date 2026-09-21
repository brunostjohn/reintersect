<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import SearchPage from "./+page.svelte";
  import SearchStoryFrame from "./SearchStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Search",
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: { page: { url: new URL("https://app.reintersect.com/search") } },
      },
    },
  });
</script>

<Story name="Empty search">
  <SearchStoryFrame><SearchPage /></SearchStoryFrame>
</Story>

<Story
  name="Loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("combobox"), "design");
    await expect(await canvas.findByRole("status", { name: "Searching" })).toBeVisible();
  }}
>
  <SearchStoryFrame state="loading"><SearchPage /></SearchStoryFrame>
</Story>

<Story
  name="Error"
  parameters={{ docs: { description: { story: "A failed search currently leaves the results blank." } } }}
  play={async ({ canvasElement }) => {
    await userEvent.type(within(canvasElement).getByRole("combobox"), "design");
  }}
>
  <SearchStoryFrame state="error"><SearchPage /></SearchStoryFrame>
</Story>

<Story
  name="No results"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("combobox"), "design");
    await expect(await canvas.findByText("No results found.")).toBeVisible();
  }}
>
  <SearchStoryFrame><SearchPage /></SearchStoryFrame>
</Story>

<Story
  name="Results"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("combobox"), "design");
    await expect(await canvas.findByText("Product design")).toBeVisible();
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    await expect(canvas.getByRole("button", { name: "Everything" })).toHaveAttribute("aria-pressed", "true");
  }}
>
  <SearchStoryFrame state="populated"><SearchPage /></SearchStoryFrame>
</Story>
