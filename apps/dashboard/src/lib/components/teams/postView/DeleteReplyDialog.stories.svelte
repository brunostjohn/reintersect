<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DeleteReplyDialogPlayground from "./DeleteReplyDialogPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Delete reply dialog",
    component: DeleteReplyDialogPlayground,
    args: { variant: "other" },
  });
</script>

<Story name="Author" args={{ variant: "own" }} />
<Story name="Admin not author" />
<Story name="Agent reply" args={{ variant: "agent" }} />
<Story name="Agent reply that started a run" args={{ variant: "agentRun" }} />
<Story name="Agent reply with a decision" args={{ variant: "agentDecision" }} />
