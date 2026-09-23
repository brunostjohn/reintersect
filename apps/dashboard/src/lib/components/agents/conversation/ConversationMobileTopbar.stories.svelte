<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationTopbarPlayground from "./ConversationTopbarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation mobile topbar",
    component: ConversationTopbarPlayground,
    args: { surface: "mobile" },
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Populated"
  parameters={{
    docs: { description: { story: "The conversation avatar leads the title in the phone bar." } },
  }}
/>
<Story name="Renaming" args={{ renaming: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
