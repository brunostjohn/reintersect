<script module lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ModelMenu from "./ModelMenu.svelte";

  const claude = (id: string, displayName: string): ModelDetails => ({
    provider: "AnthropicClaudeCode",
    id,
    displayName,
    reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
  });
  const codex = (id: string, displayName: string): ModelDetails => ({
    provider: "OpenAICodex",
    id,
    displayName,
    reasoningEfforts: ["low", "medium", "high"],
  });
  const fixture = (id: string, displayName: string): ModelDetails => ({
    provider: "AnthropicClaudeCode",
    id,
    displayName,
    reasoningEfforts: ["low", "medium", "high"],
  });

  const CLAUDE_MODELS = [
    claude("claude-fable-5-1", "Claude Fable 5.1"),
    claude("claude-opus-5-5", "Claude Opus 5.5"),
    claude("claude-opus-4-5", "Claude Opus 4.5"),
    claude("claude-sonnet-5", "Claude Sonnet 5"),
    claude("claude-haiku-4-5-20251001", "Claude Haiku 4.5"),
  ];
  const CODEX_MODELS = [
    codex("gpt-5.6-sol", "GPT-5.6-Sol"),
    codex("gpt-5.6-terra", "GPT-5.6-Terra"),
    codex("gpt-5.4", "GPT-5.4"),
    codex("gpt-5-codex", "GPT-5-Codex"),
  ];
  const FIXTURE_MODELS = [
    fixture("fixture:echo", "Fixture: Echo"),
    fixture("fixture:slow", "Fixture: Slow stream"),
  ];
  const EVERY_MODEL = [...CLAUDE_MODELS, ...CODEX_MODELS, ...FIXTURE_MODELS];
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Model menu",
    component: ModelMenu,
    render: template,
    args: {
      models: EVERY_MODEL,
      status: "ready",
      selectedModelId: "claude-fable-5-1",
      selectedProvider: "AnthropicClaudeCode",
      onSelect: () => undefined,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof ModelMenu>)}
  <div class="flex w-[28rem] max-w-full items-center justify-end gap-2 rounded-3xl border p-3">
    <ModelMenu {...args} />
  </div>
{/snippet}

<Story name="Populated" />

<Story name="Populated on a phone" globals={PHONE_VIEWPORT} />

<Story name="With chevron" args={{ showChevron: true }} />

<Story
  name="Single provider"
  args={{
    models: [...CLAUDE_MODELS, ...FIXTURE_MODELS],
    selectedModelId: "claude-opus-5-5",
  }}
/>

<Story
  name="Narrowed to one provider"
  args={{
    models: CODEX_MODELS,
    selectedModelId: "gpt-5.6-sol",
    selectedProvider: "OpenAICodex",
    showProviderIcon: false,
  }}
/>

<Story
  name="Fixtures only"
  args={{
    models: FIXTURE_MODELS,
    selectedModelId: "fixture:echo",
  }}
/>

<Story
  name="Loading"
  args={{
    models: [],
    status: "loading",
    selectedModelId: undefined,
    selectedProvider: undefined,
  }}
/>

<Story
  name="Error"
  args={{
    models: [],
    status: "error",
    selectedModelId: undefined,
    selectedProvider: undefined,
  }}
/>

<Story
  name="Empty"
  args={{
    models: [],
    status: "empty",
    selectedModelId: undefined,
    selectedProvider: undefined,
  }}
/>
