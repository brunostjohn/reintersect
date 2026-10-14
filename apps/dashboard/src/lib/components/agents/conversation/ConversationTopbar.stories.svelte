<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationTopbarPlayground from "./ConversationTopbarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation topbar",
    component: ConversationTopbarPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Populated"
  parameters={{
    docs: {
      description: {
        story:
          "The conversation avatar leads the title, and the origin chips follow it at xl, giving the title the space first. Hovering the title shows a muted wash, and clicking it (or pressing Enter or Space on it) renames it in place.",
      },
    },
  }}
/>
<Story name="Started from a direct message" args={{ origin: "directMessage" }} />
<Story name="Renaming" args={{ renaming: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
