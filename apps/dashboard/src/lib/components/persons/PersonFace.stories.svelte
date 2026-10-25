<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PersonFacePlayground from "./PersonFacePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/People/Person face",
    component: PersonFacePlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Member, external and unnamed voice, dark" args={{ theme: "dark" }} />

<Story name="Member, external and unnamed voice, light" args={{ theme: "light" }} />
