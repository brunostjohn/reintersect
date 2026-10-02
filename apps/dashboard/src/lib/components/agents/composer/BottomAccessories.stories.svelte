<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BottomAccessoriesPlayground from "./BottomAccessoriesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Composer bar",
    component: BottomAccessoriesPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Picker on a new conversation" args={{}} />

<Story name="Picker with Codex to connect" args={{ providers: ["AnthropicClaudeCode"] }} />

<Story name="Locked label, Claude Code" args={{ locked: true, agent: "claudeCode" }} />

<Story name="Locked label, Reintersect" args={{ locked: true, agent: "reintersect" }} />

<Story name="Locked label, narrow" args={{ locked: true, agent: "codex", width: "narrow" }} />

<Story name="Loading" args={{ providers: "loading" }} />

<Story name="Models error" args={{ models: "error" }} />

<Story
  name="Gated, own conversation"
  args={{ locked: true, agent: "codex", providers: ["AnthropicClaudeCode"] }}
/>

<Story
  name="Gated, shared conversation"
  args={{ locked: true, agent: "claudeCode", shared: true, providers: ["OpenAICodex"] }}
/>

<Story
  name="Gated, reconnect"
  args={{
    locked: true,
    agent: "claudeCode",
    providers: ["AnthropicClaudeCode", "OpenAICodex"],
    staleProviders: ["AnthropicClaudeCode"],
  }}
/>
