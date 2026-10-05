<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import TeamsCollapsiblePlayground from "./TeamsCollapsiblePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circles",
    component: TeamsCollapsiblePlayground,
  });
</script>

<Story name="Unread, activity, read, and muted" />
<Story
  name="Mobile circle drawers"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>
<Story name="Scrollable circles" args={{ scrollable: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />

<Story
  name="Tablet unread badge and menu focus"
  globals={{ viewport: { value: "tablet", isRotated: false } }}
  play={async ({ canvasElement }) => {
    const badge = canvasElement.querySelector<HTMLElement>('[data-sidebar="menu-badge"]');
    const action = canvasElement.querySelector<HTMLButtonElement>('[data-sidebar="menu-action"]');
    await expect(badge).toHaveStyle({ opacity: "1" });
    action?.focus();
    await waitFor(() => expect(badge).toHaveStyle({ opacity: "0" }));
    action?.blur();
    await waitFor(() => expect(badge).toHaveStyle({ opacity: "1" }));
  }}
/>
