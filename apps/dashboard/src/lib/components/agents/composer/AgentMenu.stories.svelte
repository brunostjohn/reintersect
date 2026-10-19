<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AgentMenu from "./AgentMenu.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const openMenu = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: /^Agent: / }));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Agent menu",
    component: AgentMenu,
    render: template,
    args: {
      selected: "claudeCode",
      availability: { reintersect: "ready", claudeCode: "ready", codex: "ready" },
      onSelect: () => undefined,
      onConnect: () => undefined,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof AgentMenu>)}
  <div
    class="@container flex w-[40rem] max-w-full items-center justify-end gap-2 rounded-3xl border p-3"
  >
    <AgentMenu {...args} />
  </div>
{/snippet}

<Story name="All ready" play={openMenu} />

<Story
  name="Claude Code needs connecting"
  args={{
    selected: "reintersect",
    availability: { reintersect: "ready", claudeCode: "connect", codex: "ready" },
  }}
  play={openMenu}
/>

<Story
  name="Codex needs reconnecting"
  args={{
    selected: "claudeCode",
    availability: { reintersect: "ready", claudeCode: "ready", codex: "reconnect" },
  }}
  play={openMenu}
/>

<Story
  name="Only Reintersect ready"
  args={{
    selected: "reintersect",
    availability: { reintersect: "ready", claudeCode: "connect", codex: "connect" },
  }}
  play={openMenu}
/>

<Story name="Closed" />

<Story name="With chevron" args={{ showChevron: true }} />

<Story name="Compact" args={{ selected: "codex" }}>
  {#snippet template(args: ComponentProps<typeof AgentMenu>)}
    <div
      class="@container flex w-[20rem] max-w-full items-center justify-end gap-2 rounded-3xl border p-3"
    >
      <AgentMenu {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="On a phone"
  globals={PHONE_VIEWPORT}
  args={{
    selected: "reintersect",
    availability: { reintersect: "ready", claudeCode: "ready", codex: "reconnect" },
  }}
  play={openMenu}
/>
