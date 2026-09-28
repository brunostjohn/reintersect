<script module lang="ts">
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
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
<Story name="Agent only" args={{ typers: [CIRCLE_AGENT_ACTOR_ID] }} />
<Story name="Agent with a member" args={{ typers: [CIRCLE_AGENT_ACTOR_ID, "alex"], profiles }} />
<Story
  name="Agent with three members"
  args={{
    typers: ["alex", CIRCLE_AGENT_ACTOR_ID, "jordan", "riley"],
    profiles: [...profiles, { id: "riley", firstName: "Riley", lastName: "Patel" }],
  }}
/>
<Story
  name="Agent while members load"
  args={{ typers: ["alex", CIRCLE_AGENT_ACTOR_ID], state: "loading" }}
/>
