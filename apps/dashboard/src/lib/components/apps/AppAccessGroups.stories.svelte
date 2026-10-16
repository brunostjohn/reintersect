<script module lang="ts">
  import type { AppAccessListing } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AppAccessGroups from "./AppAccessGroups.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Apps/App access groups",
  });

  const EVERYTHING: AppAccessListing = {
    scopes: ["conversations:read", "blocks:write"],
    events: ["decision.published", "app.mentioned"],
    egressHosts: ["api.hubble.dev"],
    domains: [
      { domain: "hubble.dev", verified: true },
      { domain: "preview.hubble.dev", verified: false },
    ],
    mcpUrl: "https://hubble.dev/mcp",
    blocks: [
      { type: "deploy", title: "Deploy", insertable: true },
      { type: "release-gate", title: "Release gate", insertable: false },
    ],
    actions: [
      {
        blockType: "deploy",
        name: "promote",
        title: "Promote",
        description: "Promote the preview to production.",
        readOnly: false,
        destructive: false,
        agent: true,
      },
      {
        blockType: "deploy",
        name: "rollback",
        title: "Rollback",
        description: "Roll production back to the previous release.",
        readOnly: false,
        destructive: true,
        agent: false,
      },
      {
        blockType: "release-gate",
        name: "logs.view",
        title: "Logs view",
        description: null,
        readOnly: true,
        destructive: false,
        agent: true,
      },
    ],
    references: [{ kind: "build", title: "Build" }],
    messageActions: [
      { id: "summarize-release", label: "Summarize release", context: "conversation" },
      { id: "file-ticket", label: "File a ticket", context: "message" },
    ],
  };

  const UNKNOWN_DOMAINS: AppAccessListing = {
    ...EVERYTHING,
    domains: [{ domain: "hubble.dev" }],
  };
</script>

<Story
  name="Panels"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const actions = within(canvas.getByRole("region", { name: "Block actions" }));
    const tools = within(canvas.getByRole("region", { name: "Agent tools" }));

    await expect(canvas.getByText("In the / menu")).toBeVisible();
    await expect(actions.getByText("logs.view").tagName).toBe("CODE");
    await expect(tools.getByText("Prepare a new block")).toBeVisible();
    await expect(tools.queryByText("Rollback")).toBeNull();
    await expect(canvas.getByText("reads the conversation")).toBeVisible();
    await expect(canvas.getByText("reads the message")).toBeVisible();
  }}
>
  <div class="mx-auto w-full max-w-2xl p-4">
    <div class="flex flex-col gap-1 rounded-2xl bg-muted/50 p-1">
      <AppAccessGroups appName="Hubble" access={EVERYTHING} variant="panel" />
    </div>
  </div>
</Story>

<Story
  name="Sections with unknown domain status"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("hubble.dev")).toBeVisible();
    await expect(canvas.queryByText("Verified")).toBeNull();
  }}
>
  <div class="mx-auto max-w-[704px] p-6">
    <div class="divide-y divide-muted-foreground/20 rounded-xl border border-muted-foreground/20">
      <AppAccessGroups appName="Hubble" access={UNKNOWN_DOMAINS} variant="section" />
    </div>
  </div>
</Story>

<Story name="Narrow panels">
  <div class="w-full max-w-[360px] p-4">
    <div class="flex flex-col gap-1 rounded-2xl bg-muted/50 p-1">
      <AppAccessGroups appName="Hubble" access={EVERYTHING} variant="panel" />
    </div>
  </div>
</Story>
