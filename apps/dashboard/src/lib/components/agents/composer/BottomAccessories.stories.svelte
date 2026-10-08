<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BottomAccessoriesPlayground from "./BottomAccessoriesPlayground.svelte";

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };
  const SMALL_PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Composer bar",
    component: BottomAccessoriesPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Picker on a new conversation" args={{}} />

<Story name="Picker with Codex to connect" args={{ providers: ["AnthropicClaudeCode"] }} />

<Story name="New chat shared with the workspace" args={{ autoShareCircleName: "General" }} />

<Story name="New chat kept private" args={{ autoShareCircleName: "General", keepPrivate: true }} />

<Story
  name="New chat shared, long circle name"
  args={{ autoShareCircleName: "Everyone at Gigi, all hands and announcements" }}
/>

<Story name="New chat shared, narrow" args={{ autoShareCircleName: "General", width: "narrow" }} />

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

<Story name="Phone, new chat" args={{}} globals={PHONE} />

<Story
  name="Phone, new chat shared with the workspace"
  args={{ autoShareCircleName: "General" }}
  globals={PHONE}
/>

<Story
  name="Phone, smallest screen"
  args={{ autoShareCircleName: "Everyone at Gigi, all hands and announcements" }}
  globals={SMALL_PHONE}
/>

<Story
  name="Phone, locked Claude Code chat"
  args={{ locked: true, agent: "claudeCode" }}
  globals={PHONE}
/>
