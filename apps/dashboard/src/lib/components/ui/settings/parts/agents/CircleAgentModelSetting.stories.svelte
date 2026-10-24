<script module lang="ts">
  import type { ModelDetails } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CircleAgentModelSetting from "./CircleAgentModelSetting.svelte";
  import CircleAgentModelStoryProvider from "./CircleAgentModelStoryProvider.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Reintersect model",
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

  const OPUS_OVERRIDE = {
    provider: "AnthropicClaudeCode" as const,
    modelId: "claude-opus-5-5",
    reasoningEffort: "xhigh" as const,
  };
  const SOL_OVERRIDE = {
    provider: "OpenAICodex" as const,
    modelId: "gpt-5.6-sol",
    reasoningEffort: "medium" as const,
  };
  const WORKSPACE = {
    provider: null,
    models: [
      {
        provider: "AnthropicClaudeCode" as const,
        modelId: "claude-sonnet-5",
        reasoningEffort: null,
      },
      {
        provider: "OpenAICodex" as const,
        modelId: "gpt-5.6-terra",
        reasoningEffort: "low" as const,
      },
    ],
  };
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const switchToWorkspaceDefault = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("radio", { name: /Use workspace default/ }));
  };
</script>

<Story name="Loading">
  <CircleAgentModelStoryProvider models={EVERY_MODEL} memberModel="loading">
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Failed to load">
  <CircleAgentModelStoryProvider models={EVERY_MODEL} workspace="error">
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="No provider connected">
  <CircleAgentModelStoryProvider models={[]} workspace={WORKSPACE}>
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Workspace default">
  <CircleAgentModelStoryProvider models={EVERY_MODEL} workspace={WORKSPACE}>
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Workspace default not set">
  <CircleAgentModelStoryProvider models={CLAUDE_MODELS}>
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Specific model">
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    memberModel={OPUS_OVERRIDE}
    workspace={WORKSPACE}
  >
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Specific model no longer connected">
  <CircleAgentModelStoryProvider
    models={CLAUDE_MODELS}
    memberModel={SOL_OVERRIDE}
    workspace={WORKSPACE}
  >
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Saving" play={switchToWorkspaceDefault}>
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    memberModel={OPUS_OVERRIDE}
    workspace={WORKSPACE}
    saving
  >
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Specific model on a phone" globals={PHONE_VIEWPORT}>
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    memberModel={OPUS_OVERRIDE}
    workspace={WORKSPACE}
  >
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>

<Story name="Workspace subscription available">
  <CircleAgentModelStoryProvider
    models={EVERY_MODEL}
    workspace={WORKSPACE}
    pool={{ claudeUsable: true, codexUsable: false }}
  >
    <CircleAgentModelSetting />
  </CircleAgentModelStoryProvider>
</Story>
