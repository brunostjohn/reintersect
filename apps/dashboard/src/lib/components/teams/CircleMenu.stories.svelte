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

<Story name="External circle you run, not connected yet">
  <CircleActionsPlayground external="unconnected" />
</Story>

<Story name="External circle you host">
  <CircleActionsPlayground external="host" />
</Story>

<Story name="Right-click menu on an external circle">
  <CircleActionsPlayground menu="contextMenu" external="unconnected" />
</Story>

<Story name="Mirrored copy offers no Add connection">
  <CircleActionsPlayground external="mirror" />
</Story>

<Story name="External circle for a member offers no Add connection">
  <CircleActionsPlayground external="unconnected" admin={false} />
</Story>
