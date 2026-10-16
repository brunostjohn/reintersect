<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, within } from "storybook/test";
  import { ACME, WORKSPACES } from "./consentFixtures";
  import WorkspacePicker from "./WorkspacePicker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Install workspace picker",
    component: WorkspacePicker,
    args: { workspaces: WORKSPACES, currentId: ACME.id, onswitch: fn() },
  });
</script>

<Story
  name="Several workspaces"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByLabelText("Workspace")).toHaveTextContent("Acme");
  }}
/>

<Story name="Switching" args={{ switching: true }} />

<Story
  name="One workspace renders nothing"
  args={{ workspaces: [ACME] }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByLabelText("Workspace")).toBeNull();
  }}
/>
