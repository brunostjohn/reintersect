<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReplyDropdownContentsPlayground from "./ReplyDropdownContentsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Reply menu",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Dropdown on your own reply">
  <ReplyDropdownContentsPlayground />
</Story>

<Story name="Dropdown on somebody else's reply">
  <ReplyDropdownContentsPlayground authored={false} />
</Story>

<Story name="Dropdown on a thread reply">
  <ReplyDropdownContentsPlayground isSubReply />
</Story>

<Story name="Right-click menu">
  <ReplyDropdownContentsPlayground menu="contextMenu" />
</Story>

<Story name="Admin not author">
  <ReplyDropdownContentsPlayground authored={false} circleRole="admin" />
</Story>

<Story name="Owner not author">
  <ReplyDropdownContentsPlayground authored={false} circleRole="owner" />
</Story>

<Story name="Loading">
  <ReplyDropdownContentsPlayground authored={false} circleRole="admin" state="loading" />
</Story>

<Story name="Error">
  <ReplyDropdownContentsPlayground authored={false} circleRole="admin" state="error" />
</Story>

<Story name="Empty">
  <ReplyDropdownContentsPlayground authored={false} circleRole="admin" state="empty" />
</Story>
