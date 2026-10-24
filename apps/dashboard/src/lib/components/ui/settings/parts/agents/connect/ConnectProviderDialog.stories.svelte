<script module lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { StoryPoolConnect } from "$lib/components/ui/settings/parts/agents/WorkspaceModelPoolStoryProvider.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import WorkspaceModelPoolStoryProvider from "$lib/components/ui/settings/parts/agents/WorkspaceModelPoolStoryProvider.svelte";
  import ConnectProviderDialog from "./ConnectProviderDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Connect a workspace subscription",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

{#snippet workspaceConnect(connect: StoryPoolConnect, provider?: ModelProvider)}
  <WorkspaceModelPoolStoryProvider {connect}>
    <ConnectProviderDialog owner="workspace" {provider} open />
  </WorkspaceModelPoolStoryProvider>
{/snippet}

<Story name="Choose a provider">{@render workspaceConnect("paste")}</Story>

<Story name="Authorize a Team account">
  {@render workspaceConnect("paste", "AnthropicClaudeCode")}
</Story>

<Story name="Already connected by a member">
  {@render workspaceConnect("connectedPersonally", "AnthropicClaudeCode")}
</Story>

<Story name="Workspace subscription limit">
  {@render workspaceConnect("limitReached", "OpenAICodex")}
</Story>

<Story name="Authorize a Team account on a phone" globals={PHONE_VIEWPORT}>
  {@render workspaceConnect("paste", "AnthropicClaudeCode")}
</Story>
