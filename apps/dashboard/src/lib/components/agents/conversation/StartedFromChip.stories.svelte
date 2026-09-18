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
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
