<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerInvalid from "./ViewerInvalid.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Rotated link",
    component: ViewerInvalid,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Rotated or unknown key"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("heading", {
        name: "This link doesn't work. Ask whoever shared it for a new one.",
      }),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame><ViewerInvalid /></ViewerStoryFrame>
</Story>

<Story asChild name="Phone width" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame><ViewerInvalid /></ViewerStoryFrame>
</Story>
