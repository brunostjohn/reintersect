<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ExternalCollapsiblePlayground from "./ExternalCollapsiblePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/External",
    component: ExternalCollapsiblePlayground,
  });
</script>

<Story name="Slack, Discord, Reintersect and disconnected peers" />
<Story name="Seven external circles without See all" args={{ state: "exactly-seven" }} />
<Story name="Every state with the create row" args={{ state: "mixed", admin: true }} />
<Story name="Top seven, See all with hidden news" args={{ state: "hidden-news" }} />
<Story
  name="External pins above seven active circles"
  args={{ state: "mixed", pinned: ["team-globex", "team-launch"] }}
/>
<Story
  name="Only pinned external circles"
  args={{
    pinned: ["team-rocicorp", "team-hooli-discord", "team-acme", "team-northwind"],
  }}
/>
<Story name="Discord paused, lapsed, revoked and long names" args={{ state: "discord" }} />
<Story name="No external circles yet, create row only" args={{ state: "empty", admin: true }} />
<Story name="Long names on a disconnected copy" args={{ state: "long-names" }} />
<Story name="Loading renders nothing" args={{ state: "loading" }} />
<Story name="Peer lookup error keeps the circles" args={{ state: "error" }} />
<Story name="Empty for a member renders nothing" args={{ state: "empty" }} />
