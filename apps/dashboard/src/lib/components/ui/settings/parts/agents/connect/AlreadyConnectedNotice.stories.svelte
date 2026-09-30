<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AlreadyConnectedNotice from "./AlreadyConnectedNotice.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Model providers/Already connected",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

{#snippet frame(provider: "AnthropicClaudeCode" | "OpenAICodex")}
  <main class="min-h-screen bg-background p-4 text-foreground sm:p-10">
    <div class="mx-auto w-full max-w-md rounded-xl border bg-background p-6 shadow-lg">
      <AlreadyConnectedNotice {provider} onDone={() => undefined} />
    </div>
  </main>
{/snippet}

<Story name="Claude Code"> {@render frame("AnthropicClaudeCode")} </Story>

<Story name="OpenAI Codex"> {@render frame("OpenAICodex")} </Story>

<Story name="OpenAI Codex on a phone" globals={PHONE_VIEWPORT}>
  {@render frame("OpenAICodex")}
</Story>
