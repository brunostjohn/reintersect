<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentInitiationsSetting from "./AgentInitiationsSetting.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Agent initiations",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
</script>

{#snippet setting(enabled: boolean | undefined, pending = false)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <AgentInitiationsSetting {enabled} {pending} onChange={() => undefined} />
    </div>
  </div>
{/snippet}

<Story name="On">{@render setting(true)}</Story>

<Story name="Off">{@render setting(false)}</Story>

<Story name="Saving">{@render setting(true, true)}</Story>

<Story name="Loading">{@render setting(undefined)}</Story>
