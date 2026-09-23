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
          "The conversation avatar leads the title. Hovering the title shows a muted wash, and clicking it (or pressing Enter or Space on it) renames it in place.",
      },
    },
  }}
/>
<Story name="Renaming" args={{ renaming: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
