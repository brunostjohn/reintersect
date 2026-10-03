<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ExecuteKickoffRowPlayground from "./ExecuteKickoffRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Execute Kickoff Row",
    component: ExecuteKickoffRowPlayground,
  });
</script>

<Story name="Populated" />
<Story name="No note" args={{ note: "" }} />
<Story
  name="Long note"
  args={{
    note: "Fix the agent chat paging so long turns stop hiding history, keep the reader steady while older pages land, convert replies saved in the old format when a chat opens, and open a draft PR with the e2e evidence for desktop and phone.",
  }}
/>
<Story name="From a reply" args={{ source: "reply", requester: "self" }} />
<Story
  name="From a call"
  args={{ source: "call", agent: "codex", note: "Send Ada the pricing doc before Friday." }}
/>
<Story name="Built-in agent" args={{ agent: "reintersect" }} />
<Story name="Former member" args={{ requester: "former" }} />
<Story name="Started before the model was recorded" args={{ recordedModel: false }} />
<Story name="Loading the source" args={{ source: "reply", zeroState: "loading" }} />
<Story name="Source failed to load" args={{ source: "call", zeroState: "error" }} />
