<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ComposerStoryProvider from "./ComposerStoryProvider.svelte";
  import NoModelProvider from "./NoModelProvider.svelte";

  const CODEX_CONVERSATION = {
    conversationType: "reintersect" as const,
    modelId: "gpt-5.6-sol",
    modelProvider: "OpenAICodex" as const,
    reasoningEffort: "medium" as const,
  };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/No model provider",
    component: NoModelProvider,
    render: template,
    parameters: { layout: "fullscreen" },
    args: { reason: "none" },
  });
</script>

{#snippet template(args: ComponentProps<typeof NoModelProvider>)}
  <ComposerStoryProvider providers={["AnthropicClaudeCode"]} conversation={CODEX_CONVERSATION}>
    <div class="w-[44rem] max-w-full">
      <NoModelProvider {...args} />
    </div>
  </ComposerStoryProvider>
{/snippet}

<Story name="Nothing connected" />

<Story name="Nothing connected, shared" args={{ isShared: true }} />

<Story name="Stale" args={{ reason: "stale", staleProviders: ["AnthropicClaudeCode"] }} />

<Story
  name="Stale, several providers"
  args={{ reason: "stale", staleProviders: ["AnthropicClaudeCode", "OpenAICodex"] }}
/>

<Story
  name="Missing for model"
  args={{ reason: "missingForModel", requiredProvider: "OpenAICodex", chatId: "conversation-story" }}
/>

<Story
  name="Missing for agent, own conversation"
  args={{ reason: "missingForAgent", agent: "codex", chatId: "conversation-story" }}
/>

<Story
  name="Missing for agent, shared conversation"
  args={{
    reason: "missingForAgent",
    agent: "claudeCode",
    chatId: "conversation-story",
    isShared: true,
  }}
/>

<Story
  name="Stale, locked agent"
  args={{
    reason: "stale",
    agent: "claudeCode",
    staleProviders: ["AnthropicClaudeCode"],
    chatId: "conversation-story",
  }}
/>
