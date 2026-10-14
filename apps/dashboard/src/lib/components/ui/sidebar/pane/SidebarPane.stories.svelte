<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import {
    SIDEBAR_WIDTH_DEFAULT_PX,
    SIDEBAR_WIDTH_MAX_PX,
    SIDEBAR_WIDTH_MIN_PX,
  } from "$lib/preferences/sidebarLayout";
  import SidebarPanePlayground from "./SidebarPanePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Resizable pane",
    component: SidebarPanePlayground,
    parameters: { layout: "fullscreen" },
  });

  const WIDTH_TOLERANCE_PX = 2;

  const expectPaneWidth = (canvasElement: HTMLElement, width: number) =>
    waitFor(() => {
      const pane = canvasElement.querySelector<HTMLElement>("[data-sidebar-pane]");

      expect(Math.abs((pane?.getBoundingClientRect().width ?? 0) - width)).toBeLessThanOrEqual(
        WIDTH_TOLERANCE_PX,
      );
    });
</script>

<Story
  name="Minimum width"
  args={{ width: SIDEBAR_WIDTH_MIN_PX }}
  play={async ({ canvasElement }) => {
    await expectPaneWidth(canvasElement, SIDEBAR_WIDTH_MIN_PX);
  }}
/>
<Story
  name="Default width"
  args={{ width: SIDEBAR_WIDTH_DEFAULT_PX }}
  play={async ({ canvasElement }) => {
    await expectPaneWidth(canvasElement, SIDEBAR_WIDTH_DEFAULT_PX);
  }}
/>
<Story
  name="Maximum width"
  args={{ width: SIDEBAR_WIDTH_MAX_PX }}
  play={async ({ canvasElement }) => {
    await expectPaneWidth(canvasElement, SIDEBAR_WIDTH_MAX_PX);
  }}
/>
<Story
  name="Keyboard resize in 8px steps"
  args={{ width: SIDEBAR_WIDTH_DEFAULT_PX }}
  play={async ({ canvasElement }) => {
    const handle = within(canvasElement).getByRole("separator");

    await expectPaneWidth(canvasElement, SIDEBAR_WIDTH_DEFAULT_PX);
    handle.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expectPaneWidth(canvasElement, SIDEBAR_WIDTH_DEFAULT_PX + 16);
  }}
/>
