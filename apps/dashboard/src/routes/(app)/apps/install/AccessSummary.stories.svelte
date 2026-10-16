<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AccessSummary from "./AccessSummary.svelte";
  import {
    LAUNCHPAD_ACCESS,
    LAUNCHPAD_RECONSENT,
    LAUNCHPAD_REQUEST,
    NO_ACCESS,
  } from "./consentFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Install access summary",
    component: AccessSummary,
    render: template,
    args: { appName: LAUNCHPAD_REQUEST.app.name, access: LAUNCHPAD_ACCESS },
  });
</script>

{#snippet template(args: ComponentProps<typeof AccessSummary>)}
  <div class="mx-auto w-full max-w-2xl p-4"><AccessSummary {...args} /></div>
{/snippet}

<Story
  name="Everything an app can ask for"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const actions = within(canvas.getByRole("region", { name: "Block actions" }));

    await expect(canvas.getAllByText("In the / menu")).toHaveLength(2);
    await expect(actions.getByText("Read-only")).toBeVisible();
    await expect(actions.getByText("Makes changes")).toBeVisible();
    await expect(actions.getByText("Destructive")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Agent tools" })).toBeVisible();
    await expect(canvas.getByRole("region", { name: "MCP server" })).toBeVisible();
    await expect(canvas.getByText("Verified")).toBeVisible();
    await expect(canvas.getByText("Not verified")).toBeVisible();
  }}
/>

<Story
  name="Nothing requested"
  args={{ access: NO_ACCESS }}
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Launchpad doesn't ask to read or change anything in your workspace.",
      ),
    ).toBeVisible();
  }}
/>

<Story name="Only workspace data" args={{ access: { ...NO_ACCESS, scopes: ["decisions:read"] } }} />

<Story
  name="New access in an update"
  args={{ access: LAUNCHPAD_RECONSENT.added, blockCatalog: LAUNCHPAD_RECONSENT.access.blocks }}
/>

<Story name="Narrow" asChild>
  <div class="w-full max-w-[360px] p-4">
    <AccessSummary appName={LAUNCHPAD_REQUEST.app.name} access={LAUNCHPAD_ACCESS} />
  </div>
</Story>
