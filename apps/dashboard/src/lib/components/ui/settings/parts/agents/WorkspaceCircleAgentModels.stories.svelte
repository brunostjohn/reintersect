<script module lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CircleAgentModelStoryProvider from "./CircleAgentModelStoryProvider.svelte";
  import WorkspaceCircleAgentModels from "./WorkspaceCircleAgentModels.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace Reintersect model",
    parameters: { layout: "fullscreen" },
  });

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

  const CLAUDE_MODELS = [
    claude("claude-fable-5-1", "Claude Fable 5.1"),
    claude("claude-opus-5-5", "Claude Opus 5.5"),
    claude("claude-sonnet-5", "Claude Sonnet 5"),
    claude("claude-haiku-4-5-20251001", "Claude Haiku 4.5"),
  ];
  const CODEX_MODELS = [
    codex("gpt-5.6-sol", "GPT-5.6-Sol"),
    codex("gpt-5.6-terra", "GPT-5.6-Terra"),
    codex("gpt-5.4", "GPT-5.4"),
  ];
  const EVERY_MODEL = [...CLAUDE_MODELS, ...CODEX_MODELS];

  const SONNET_DEFAULT = {
    provider: "AnthropicClaudeCode" as const,
    modelId: "claude-sonnet-5",
    reasoningEffort: "medium" as const,
  };
  const TERRA_DEFAULT = {
    provider: "OpenAICodex" as const,
    modelId: "gpt-5.6-terra",
    reasoningEffort: "low" as const,
  };
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const clearClaudeDefault = async () => {
    const body = within(document.body);

    await userEvent.click(
      await body.findByRole("button", { name: "Clear the Claude Code default" }),
    );
  };
</script>

<Story name="Loading">
  <CircleAgentModelStoryProvider models={EVERY_MODEL} workspace="loading">
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Failed to load">
  <CircleAgentModelStoryProvider models={EVERY_MODEL} workspace="error">
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="No provider connected">
  <CircleAgentModelStoryProvider models={[]}>
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Nothing set yet">
  <CircleAgentModelStoryProvider models={EVERY_MODEL}>
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Both providers set">
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    workspace={{ provider: "OpenAICodex", models: [SONNET_DEFAULT, TERRA_DEFAULT] }}
  >
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Set by someone with another provider">
  <CircleAgentModelStoryProvider
    models={CLAUDE_MODELS}
    workspace={{ provider: null, models: [SONNET_DEFAULT, TERRA_DEFAULT] }}
  >
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Saving" play={clearClaudeDefault}>
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    workspace={{ provider: "AnthropicClaudeCode", models: [SONNET_DEFAULT, TERRA_DEFAULT] }}
    saving
  >
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Both providers set on a phone" globals={PHONE_VIEWPORT}>
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    workspace={{ provider: "OpenAICodex", models: [SONNET_DEFAULT, TERRA_DEFAULT] }}
  >
    <WorkspaceCircleAgentModels />
  </CircleAgentModelStoryProvider>
</Story>
