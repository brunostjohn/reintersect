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
<Story name="Mobile sent reply" args={{ state: "sent", compact: true }} />
<Story name="Mobile sent reply and unread" args={{ state: "sent-unread", compact: true }} />
<Story name="Mobile sent reply loading" args={{ state: "sent-busy", compact: true }} />
<Story name="Mobile sent reply navigation error" args={{ state: "sent-error", compact: true }} />
<Story name="Desktop unread destination" args={{ state: "unread" }} />
<Story name="Desktop all read" args={{ state: "read" }} />
<Story name="Desktop navigation error" args={{ state: "error" }} />
<Story name="Desktop sent reply" args={{ state: "sent" }} />
<Story name="Desktop sent reply and unread" args={{ state: "sent-unread" }} />
<Story name="Desktop sent reply loading" args={{ state: "sent-busy" }} />
<Story name="Desktop sent reply navigation error" args={{ state: "sent-error" }} />
