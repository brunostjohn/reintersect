<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PostReplyDockPlayground from "./PostReplyDockPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply dock",
    component: PostReplyDockPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Connection still loading renders nothing" args={{ state: "loading" }} />
<Story name="Read-only copy after a disconnect" args={{ state: "disconnected" }} />
<Story name="Read-only copy after the host circle was deleted" args={{ state: "host-gone" }} />
<Story
  name="Read-only copy without a counterpart renders nothing"
  args={{ state: "no-counterpart" }}
/>
