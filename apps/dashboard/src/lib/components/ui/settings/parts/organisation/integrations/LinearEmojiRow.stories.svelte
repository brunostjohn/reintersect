<script module lang="ts">
  import type { LinearEmojiStatus } from "./useLinearEmoji.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import LinearEmojiRow from "./LinearEmojiRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Linear emoji row",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
</script>

{#snippet emojiRow(status: LinearEmojiStatus, provisionedBefore: boolean, provisioning: boolean)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection title="Settings">
        <LinearEmojiRow {status} {provisionedBefore} {provisioning} onprovision={() => undefined} />
      </IntegrationSection>
    </div>
  </div>
{/snippet}

<Story name="Present">{@render emojiRow("present", true, false)}</Story>

<Story name="Missing">{@render emojiRow("missing", false, false)}</Story>

<Story name="Deleted from the workspace">{@render emojiRow("missing", true, false)}</Story>

<Story name="Provisioning">{@render emojiRow("missing", true, true)}</Story>

<Story name="Loading">{@render emojiRow("loading", false, false)}</Story>

<Story name="Check failed">{@render emojiRow("failed", true, false)}</Story>
