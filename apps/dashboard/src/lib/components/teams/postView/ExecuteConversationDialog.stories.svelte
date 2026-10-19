<script module lang="ts">
  import type { ConversationType, ModelProvider } from "@reintersect/database/browser";
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type { StoryQueryState } from "$lib/components/agents/composer/ComposerStoryProvider.svelte";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ComposerStoryProvider from "$lib/components/agents/composer/ComposerStoryProvider.svelte";
  import ExecuteConversationDialogStoryFrame from "./ExecuteConversationDialogStoryFrame.svelte";

  interface ExecuteDialogStoryArgs {
    agent?: ConversationType;
    providers?: StoryQueryState<readonly ModelProvider[]>;
    staleProviders?: readonly ModelProvider[];
    models?: readonly ModelDetails[] | "error";
    submitting?: boolean;
  }

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const page = ({ canvasElement }: PlayContext) => within(canvasElement.ownerDocument.body);

  const openAgentMenu = async (context: PlayContext) => {
    await userEvent.click(await page(context).findByRole("button", { name: /^Agent: / }));
  };

  const submit = async (context: PlayContext) => {
    const dialog = await page(context).findByRole("dialog");
    const action = await within(dialog).findByRole("button", { name: m.circles_execute_action() });

    await userEvent.click(action);
  };

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Execute dialog",
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet dialog({ agent, providers, staleProviders, models, submitting }: ExecuteDialogStoryArgs)}
  <ComposerStoryProvider {providers} {staleProviders} {models}>
    <ExecuteConversationDialogStoryFrame {agent} {submitting} />
  </ComposerStoryProvider>
{/snippet}

<Story name="Reintersect picked">{@render dialog({})}</Story>

<Story name="Claude Code picked">{@render dialog({ agent: "claudeCode" })}</Story>

<Story name="Codex picked">{@render dialog({ agent: "codex" })}</Story>

<Story name="Agent menu open" play={openAgentMenu}>
  {@render dialog({ agent: "claudeCode" })}
</Story>

<Story name="Codex needs connecting" play={openAgentMenu}>
  {@render dialog({ agent: "codex", providers: ["AnthropicClaudeCode"] })}
</Story>

<Story name="Codex needs reconnecting" play={openAgentMenu}>
  {@render dialog({
    agent: "codex",
    providers: ["AnthropicClaudeCode", "OpenAICodex"],
    staleProviders: ["OpenAICodex"],
  })}
</Story>

<Story name="Submitting" play={submit}>
  {@render dialog({ agent: "claudeCode", submitting: true })}
</Story>

<Story name="Loading connections">{@render dialog({ providers: "loading" })}</Story>

<Story name="Models unavailable">{@render dialog({ agent: "codex", models: "error" })}</Story>

<Story name="No provider connected">{@render dialog({ providers: [] })}</Story>

<Story
  name="On a phone"
  globals={PHONE_VIEWPORT}
  play={async (context) => {
    const scope = page(context);
    const surface = await scope.findByRole("dialog");

    await expect(surface).toHaveAttribute("data-vaul-drawer");
    await expect(scope.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    await expect(scope.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  }}
>
  {@render dialog({ agent: "claudeCode" })}
</Story>

<Story
  name="Instructions stay visible"
  play={async (context) => {
    const scope = page(context);
    const disclosure = await scope.findByText("Optional instructions", { exact: true });

    await userEvent.click(disclosure);
    const editor = scope.getByLabelText("Optional instructions");

    await userEvent.type(editor, "Keep the existing deadline.");
    await expect(editor).toBeVisible();
    await expect(disclosure).not.toBeInTheDocument();
    await expect(editor).toHaveTextContent("Keep the existing deadline.");
  }}
>
  {@render dialog({})}
</Story>
