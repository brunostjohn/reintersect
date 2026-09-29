<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StartedFromChipPlayground from "./StartedFromChipPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Started From Chip",
    component: StartedFromChipPlayground,
  });
</script>

<Story name="Populated" />
<Story
  name="Long title"
  args={{ title: "@powers, we'd like to ask you something about the upcoming launch and next steps" }}
/>
<Story name="Untitled" args={{ title: "" }} />
<Story name="Continued from a thread" args={{ replyId: "reply-story" }} />
<Story
  name="Continued from a thread, long title"
  args={{
    replyId: "reply-story",
    title: "Billing migration rollout for the EU workspaces and the rollback owner",
  }}
/>
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
