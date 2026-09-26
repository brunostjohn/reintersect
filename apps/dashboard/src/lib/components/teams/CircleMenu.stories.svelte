<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleActionsPlayground from "./CircleActionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circle menu",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Dropdown on a circle you run">
  <CircleActionsPlayground />
</Story>

<Story name="Dropdown for a member">
  <CircleActionsPlayground admin={false} />
</Story>

<Story name="Dropdown on an unread circle">
  <CircleActionsPlayground unread />
</Story>

<Story name="Dropdown on a muted circle">
  <CircleActionsPlayground muted />
</Story>

<Story name="Right-click menu">
  <CircleActionsPlayground menu="contextMenu" />
</Story>

<Story name="Bookmark actions">
  <CircleActionsPlayground showBookmarkActions />
</Story>
