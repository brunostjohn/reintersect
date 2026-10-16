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

<Story name="With app actions">
  <ReplyDropdownContentsPlayground appActions />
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

<Story name="Agent reply as the triggering member">
  <ReplyDropdownContentsPlayground agentTriggeredBy="viewer" />
</Story>

<Story name="Agent reply as a circle admin">
  <ReplyDropdownContentsPlayground agentTriggeredBy="other" circleRole="admin" />
</Story>

<Story name="Agent reply as another member">
  <ReplyDropdownContentsPlayground agentTriggeredBy="other" />
</Story>

<Story name="Read-only connected copy">
  <ReplyDropdownContentsPlayground circleRole="owner" menu="contextMenu" readOnlyCopy />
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
