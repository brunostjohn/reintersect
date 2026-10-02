<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentKindChip from "./AgentKindChip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Agent kind chip",
    component: AgentKindChip,
    render: template,
    parameters: { layout: "centered" },
    args: { agent: "claudeCode" },
  });
</script>

{#snippet template(args: ComponentProps<typeof AgentKindChip>)}
  <div class="@container flex w-[28rem] max-w-full items-center gap-1 text-muted-foreground">
    <AgentKindChip {...args} />
  </div>
{/snippet}

<Story name="Claude Code" />

<Story name="Codex" args={{ agent: "codex" }} />

<Story name="Reintersect renders nothing" args={{ agent: "reintersect" }} />

<Story name="Collapsible, wide" args={{ agent: "codex", collapsible: true }} />

<Story name="Collapsible, narrow" args={{ collapsible: true }}>
  {#snippet template(args: ComponentProps<typeof AgentKindChip>)}
    <div class="@container flex w-48 max-w-full items-center gap-1 text-muted-foreground">
      <AgentKindChip {...args} />
    </div>
  {/snippet}
</Story>
