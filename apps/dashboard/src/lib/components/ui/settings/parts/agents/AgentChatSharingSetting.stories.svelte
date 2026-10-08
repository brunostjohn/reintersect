<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentChatSharingSetting from "./AgentChatSharingSetting.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace agent chat sharing",
    component: AgentChatSharingSetting,
    parameters: { layout: "padded" },
    args: { onChange: () => undefined, onRetry: () => undefined },
  });

  const CIRCLES = [
    { id: "circle-general", name: "General", emoji: "🌍" },
    { id: "circle-growth", name: "Growth", emoji: "🚀" },
    { id: "circle-product", name: "Product", emoji: "🧭" },
  ];
</script>

<Story
  name="Sharing with General"
  args={{ view: { status: "ready", circles: CIRCLES, selectedId: "circle-general", paused: false } }}
/>

<Story
  name="Off"
  args={{ view: { status: "ready", circles: CIRCLES, selectedId: null, paused: false } }}
/>

<Story
  name="No public circles"
  args={{ view: { status: "ready", circles: [], selectedId: null, paused: false } }}
/>

<Story name="Loading" args={{ view: { status: "loading" } }} />

<Story name="Failed to load" args={{ view: { status: "failed" } }} />

<Story
  name="Paused, circle no longer public"
  args={{ view: { status: "ready", circles: CIRCLES, selectedId: null, paused: true } }}
/>

<Story
  name="Paused, no public circles left"
  args={{ view: { status: "ready", circles: [], selectedId: null, paused: true } }}
/>
