<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import UnreadRepliesStoryHost from "./UnreadRepliesStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Unread navigation",
    component: UnreadRepliesStoryHost,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ state: "loading", compact: true }} />
<Story name="Empty ready" args={{ state: "empty", compact: true }} />
<Story name="Mobile unread destination" args={{ state: "unread", compact: true }} />
<Story name="Mobile all read" args={{ state: "read", compact: true }} />
<Story name="Mobile navigation error" args={{ state: "error", compact: true }} />
<Story name="Desktop unread destination" args={{ state: "unread" }} />
<Story name="Desktop all read" args={{ state: "read" }} />
<Story name="Desktop navigation error" args={{ state: "error" }} />
