<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationOverlaysPlayground from "./ConversationOverlaysPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation overlays",
    component: ConversationOverlaysPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Long origin title" />
<Story name="Both origins" args={{ copied: true }} />
<Story name="Loading origin" args={{ state: "loading" }} />
<Story name="Unavailable origin" args={{ state: "error" }} />
<Story name="No origin" args={{ state: "empty" }} />
