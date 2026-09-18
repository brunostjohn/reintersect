<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import DecisionContent from "./DecisionContent.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Decisions/Decision content",
    component: DecisionContent,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Contributors and resolution note">
  <DecisionStoryProvider state="populated" />
</Story>

<Story asChild name="Long decision">
  <DecisionStoryProvider state="long-history" />
</Story>

<Story asChild name="Superseded content">
  <DecisionStoryProvider state="superseded" />
</Story>
