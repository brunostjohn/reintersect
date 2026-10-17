<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RowStatusGlyph from "./RowStatusGlyph.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/All conversations/Row status glyph",
    component: RowStatusGlyph,
    render: template,
    parameters: { layout: "centered" },
    args: { kind: "reintersect", waiting: false, generating: false, failed: false },
  });
</script>

{#snippet template(args: ComponentProps<typeof RowStatusGlyph>)}
  <p class="text-sm leading-5">
    <RowStatusGlyph {...args} class="mr-1.5" />File the replication-lag follow-ups in Linear
  </p>
{/snippet}

<Story name="Waiting for approval" args={{ waiting: true, generating: true }} />

<Story name="Not waiting, generating" args={{ generating: true }} />

<Story name="Failed" args={{ failed: true }} />

<Story name="Idle" />

<Story name="Idle, Claude Code" args={{ kind: "claudeCode" }} />
