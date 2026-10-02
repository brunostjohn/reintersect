<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AgentLabel from "./AgentLabel.svelte";

  const showTooltip = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.hover(await within(canvasElement).findByText("Claude Code"));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Agent label",
    component: AgentLabel,
    render: template,
    args: { agent: "claudeCode" },
  });
</script>

{#snippet template(args: ComponentProps<typeof AgentLabel>)}
  <Tooltip.Provider delayDuration={0}>
    <div
      class="@container flex w-[40rem] max-w-full items-center justify-end gap-2 rounded-3xl border p-3"
    >
      <AgentLabel {...args} />
    </div>
  </Tooltip.Provider>
{/snippet}

<Story name="Reintersect" args={{ agent: "reintersect" }} />

<Story name="Claude Code" />

<Story name="Codex" args={{ agent: "codex" }} />

<Story name="Claude Code with tooltip" play={showTooltip} />

<Story name="Compact" args={{ agent: "codex" }}>
  {#snippet template(args: ComponentProps<typeof AgentLabel>)}
    <Tooltip.Provider delayDuration={0}>
      <div
        class="@container flex w-[20rem] max-w-full items-center justify-end gap-2 rounded-3xl border p-3"
      >
        <AgentLabel {...args} />
      </div>
    </Tooltip.Provider>
  {/snippet}
</Story>
