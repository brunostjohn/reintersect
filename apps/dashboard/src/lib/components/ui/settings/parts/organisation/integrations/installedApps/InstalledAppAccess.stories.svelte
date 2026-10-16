<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import {
    STORY_APP_INSTALL,
    STORY_APP_INSTALL_BARE,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import InstalledAppAccess from "./InstalledAppAccess.svelte";
  import { installedAppAccessOf } from "./installedAppAccess";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Installed app access",
  });

  const HUBBLE_MANIFEST = STORY_APP_INSTALL.version.manifest;

  const FULL = installedAppAccessOf({
    scopes: STORY_APP_INSTALL.scopes,
    manifest: { ...HUBBLE_MANIFEST, mcp: { url: "https://hubble.dev/mcp", auth: "oauth" } },
  });
  const ONLY_BLOCKS = installedAppAccessOf({
    scopes: [],
    manifest: {
      ...HUBBLE_MANIFEST,
      egressHosts: [],
      domains: [],
      references: [],
      messageActions: [],
      events: [],
    },
  });
  const NONE = installedAppAccessOf({
    scopes: STORY_APP_INSTALL_BARE.scopes,
    manifest: STORY_APP_INSTALL_BARE.version.manifest,
  });
  const UNREADABLE = installedAppAccessOf({ scopes: ["decisions:read"], manifest: null });
</script>

<Story
  name="Full access"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const blocks = within(canvas.getByRole("region", { name: "Blocks" }));
    const actions = within(canvas.getByRole("region", { name: "Block actions" }));
    const tools = within(canvas.getByRole("region", { name: "Agent tools" }));

    await expect(blocks.getByText("In the / menu")).toBeVisible();
    await expect(actions.getByText("Destructive")).toBeVisible();
    await expect(tools.getByText("Prepare a new block")).toBeVisible();
    await expect(tools.queryByText("Rollback")).toBeNull();
    await expect(canvas.getByRole("region", { name: "MCP server" })).toBeVisible();
  }}
>
  <div class="mx-auto max-w-[704px] space-y-4 p-6">
    <InstalledAppAccess appName="Hubble" access={FULL} />
  </div>
</Story>

<Story name="Only blocks and actions">
  <div class="mx-auto max-w-[704px] space-y-4 p-6">
    <InstalledAppAccess appName="Hubble" access={ONLY_BLOCKS} />
  </div>
</Story>

<Story name="No access">
  <div class="mx-auto max-w-[704px] space-y-4 p-6">
    <InstalledAppAccess appName="World clock" access={NONE} />
  </div>
</Story>

<Story name="Manifest unreadable">
  <div class="mx-auto max-w-[704px] space-y-4 p-6">
    <InstalledAppAccess appName="Hubble" access={UNREADABLE} />
  </div>
</Story>

<Story name="Narrow">
  <div class="max-w-[360px] space-y-4 p-4">
    <InstalledAppAccess appName="Hubble" access={FULL} />
  </div>
</Story>
