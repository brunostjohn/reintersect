<script module lang="ts">
  import type { ViewerStartLink } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerConversionBanner from "./ViewerConversionBanner.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { STORY_HREF, STORY_START } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const PHONE_320 = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const LONG_WORKSPACE = "Acme Engineering and Partnerships Group";
  const START_LINK: ViewerStartLink = { href: STORY_HREF };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Conversion banner",
    component: ViewerConversionBanner,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Desktop"
  play={async ({ canvasElement }) => {
    const banner = within(canvasElement).getByTestId("connect-viewer-conversion-banner");
    await expect(within(banner).getByText("Get back to building.")).toBeVisible();
    await expect(
      within(banner).getByText(
        "Like Acme, your team can turn conversations into decisions agents act on.",
      ),
    ).toBeVisible();
    await expect(within(banner).queryByRole("list")).toBeNull();
    const button = within(banner).getByRole("button", { name: "Bring your team to Reintersect" });
    await expect(button).toHaveAttribute("type", "submit");
    await expect(button.closest("form")).toHaveAttribute("action", STORY_HREF);
    await expect(button).toHaveAccessibleDescription("Free for 30 days");
  }}
>
  <ViewerStoryFrame
    ><ViewerConversionBanner workspace="Acme" start={STORY_START} /></ViewerStoryFrame
  >
</Story>

<Story
  asChild
  name="Link"
  play={async ({ canvasElement }) => {
    const banner = within(canvasElement).getByTestId("connect-viewer-conversion-banner");
    const link = within(banner).getByRole("link", { name: "Bring your team to Reintersect" });
    await expect(link).toHaveAttribute("href", STORY_HREF);
    await expect(link).toHaveAccessibleDescription("Free for 30 days");
    await expect(banner.querySelector("form")).toBeNull();
  }}
>
  <ViewerStoryFrame
    ><ViewerConversionBanner workspace="Acme" start={START_LINK} /></ViewerStoryFrame
  >
</Story>

<Story asChild name="Desktop in light mode" parameters={LIGHT}>
  <ViewerStoryFrame
    ><ViewerConversionBanner workspace="Acme" start={STORY_START} /></ViewerStoryFrame
  >
</Story>

<Story
  asChild
  name="Phone"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const banner = within(canvasElement).getByTestId("connect-viewer-conversion-banner");
    const button = within(banner).getByRole("button");
    await expect(within(banner).getByText("Get back to building.")).toBeVisible();
    await expect(button).toHaveTextContent("Bring your team");
    await expect(button.nextElementSibling).toHaveTextContent("Free for 30 days");
  }}
>
  <ViewerStoryFrame>
    <ViewerConversionBanner workspace="Rocicorp" start={STORY_START} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Phone in light mode" globals={PHONE_VIEWPORT} parameters={LIGHT}>
  <ViewerStoryFrame>
    <ViewerConversionBanner workspace="Rocicorp" start={STORY_START} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Narrowest phone" globals={PHONE_320}>
  <ViewerStoryFrame>
    <ViewerConversionBanner workspace="Rocicorp" start={STORY_START} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Narrowest phone in light mode" globals={PHONE_320} parameters={LIGHT}>
  <ViewerStoryFrame>
    <ViewerConversionBanner workspace="Rocicorp" start={STORY_START} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Long workspace name on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerConversionBanner workspace={LONG_WORKSPACE} start={STORY_START} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Long workspace name on desktop">
  <ViewerStoryFrame>
    <ViewerConversionBanner workspace={LONG_WORKSPACE} start={STORY_START} />
  </ViewerStoryFrame>
</Story>
