<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import Playground from "./AgentConversationMentionPlayground.svelte";

  const { Story } = defineMeta({
    title: "Agents/Conversation mention",
    component: Playground,
  });
</script>

<Story name="Agent chat" args={{ state: "agent" }} />
<Story name="Untitled agent chat" args={{ state: "untitled" }} />
<Story name="Circle conversation" args={{ state: "post" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Agent query error" args={{ state: "error" }} />
<Story name="Post query error" args={{ state: "post-error" }} />
<Story name="Unavailable" args={{ state: "empty" }} />
