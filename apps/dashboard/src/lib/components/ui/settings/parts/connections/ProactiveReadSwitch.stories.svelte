<script module lang="ts">
  import type { ProactiveReadState } from "./proactiveReads";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConnectionsListPlayground from "./ConnectionsListPlayground.svelte";
  import ProactiveReadSwitch from "./ProactiveReadSwitch.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Proactive read switch",
    parameters: { layout: "fullscreen" },
  });

  const GMAIL = { source: "composio" as const, key: "gmail" };
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

{#snippet proactiveSwitch(read: ProactiveReadState)}
  <ConnectionsListPlayground composio={[]} mcpConnections={[]}>
    <div
      class="mx-auto mt-10 w-full max-w-[704px] rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
    >
      <ProactiveReadSwitch {read} />
    </div>
  </ConnectionsListPlayground>
{/snippet}

<Story name="Loading">
  {@render proactiveSwitch({ target: GMAIL, enabled: undefined, failed: false })}
</Story>

<Story name="Error">
  {@render proactiveSwitch({ target: GMAIL, enabled: undefined, failed: true })}
</Story>

<Story name="Off"
  >{@render proactiveSwitch({ target: GMAIL, enabled: false, failed: false })}</Story
>

<Story name="On">{@render proactiveSwitch({ target: GMAIL, enabled: true, failed: false })}</Story>

<Story name="On, on a phone" globals={PHONE_VIEWPORT}>
  {@render proactiveSwitch({ target: GMAIL, enabled: true, failed: false })}
</Story>
