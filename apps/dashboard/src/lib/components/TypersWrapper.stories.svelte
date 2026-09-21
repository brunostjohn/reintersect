<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TypersWrapperPlayground from "./TypersWrapperPlayground.svelte";

  const profiles = [
    { id: "alex", firstName: "Alex", lastName: "Morgan" },
    { id: "jordan", firstName: "Jordan", lastName: "Lee" },
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Activity/Typing members",
    component: TypersWrapperPlayground,
  });
</script>

<Story name="Populated" args={{ typers: ["alex", "jordan"], profiles }} />
<Story name="Loading" args={{ typers: ["alex"], state: "loading" }} />
<Story name="Error" args={{ typers: ["alex"], state: "error" }} />
<Story name="Empty" args={{ typers: [] }} />
<Story
  name="Partial client data"
  args={{ typers: ["alex", "jordan"], profiles: profiles.slice(0, 1), state: "loading" }}
/>
