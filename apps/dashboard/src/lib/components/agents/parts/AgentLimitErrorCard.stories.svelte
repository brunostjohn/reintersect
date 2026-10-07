<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentLimitErrorCardPlayground from "./AgentLimitErrorCardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Agent limit error card",
    component: AgentLimitErrorCardPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Accounts loading" args={{ accounts: "loading" }} />

<Story name="Accounts error" args={{ accounts: "error" }} />

<Story name="No accounts" args={{ accounts: "empty" }} />

<Story name="Every account limited" args={{ accounts: "limited" }} />

<Story name="Another account frees up" args={{ accounts: "freeing" }} />

<Story name="Another account ready" args={{ accounts: "ready" }} />

<Story name="Resume fails" args={{ accounts: "limited", resumeFails: true }} />
