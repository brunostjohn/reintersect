<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerDisconnectedBanner from "./ViewerDisconnectedBanner.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Disconnected banner",
    component: ViewerDisconnectedBanner,
  });
</script>

<Story
  name="Without an end date"
  args={{ endedAt: null }}
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("This connection ended. You're looking at an archive."),
    ).toBeVisible();
  }}
/>

<Story
  name="With an end date"
  args={{ endedAt: "2026-09-20T12:00:00.000Z" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^This connection ended on /)).toBeVisible();
  }}
/>

<Story name="Phone width" args={{ endedAt: "2026-09-20T12:00:00.000Z" }} globals={PHONE_VIEWPORT} />
