<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationPanelPlayground from "./ConversationPanelPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Conversation panel",
    component: ConversationPanelPlayground,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Populated" />
<Story name="Dragging" args={{ dragging: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Empty read-only" args={{ state: "empty", canWrite: false }} />
