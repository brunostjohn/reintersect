<script module lang="ts">
  import { Button } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { AppLogo } from "$lib/components/apps";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import GranolaIcon from "$lib/components/ui/settings/parts/organisation/integrations/GranolaIcon.svelte";
  import LinearIcon from "$lib/components/ui/settings/parts/organisation/integrations/LinearIcon.svelte";
  import McpServerTile from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerTile.svelte";
  import IntegrationDirectoryRow from "./IntegrationDirectoryRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Integration directory row",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
  const LIST =
    "overflow-hidden rounded-xl border border-muted-foreground/20 divide-y divide-muted-foreground/20";
  const CONNECT_CLASS =
    "h-8 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700";

  const LONG_DETAIL =
    "Connected as reintersect-engineering-platform by Bruno St John since 21 Sept 2026";
</script>

{#snippet connect()}
  <Button size="sm" class={CONNECT_CLASS}>Connect</Button>
{/snippet}

{#snippet appLogo()}
  <AppLogo appId="app-hubble" name="Hubble" iconAssetId={null} />
{/snippet}

{#snippet serverTile()}
  <McpServerTile />
{/snippet}

<Story name="Connected">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          icon={GithubIcon}
          title="GitHub"
          detail="3 repositories"
          href="/settings/workspace/integrations/github"
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Not connected">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          icon={GranolaIcon}
          title="Granola"
          detail="Meeting notes and transcripts become memory for the circles you choose."
          action={connect}
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Not connected to the workspace">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          icon={LinearIcon}
          title="Linear"
          detail="Not connected to the workspace"
          href="/settings/workspace/integrations/linear"
          muted
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Long detail truncates">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          icon={GithubIcon}
          title="GitHub"
          detail={LONG_DETAIL}
          href="/settings/workspace/integrations/github"
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Workspace directory">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          icon={GithubIcon}
          title="GitHub"
          detail="3 repositories"
          href="/settings/workspace/integrations/github"
        />
        <IntegrationDirectoryRow
          icon={LinearIcon}
          title="Linear"
          detail="Reintersect lost access on 20 Sept 2026"
          href="/settings/workspace/integrations/linear"
        />
        <IntegrationDirectoryRow
          icon={GranolaIcon}
          title="Granola"
          detail="Meeting notes and transcripts become memory for the circles you choose."
          action={connect}
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Circle directory">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          icon={GithubIcon}
          title="GitHub"
          detail="2 repositories"
          href="/settings/circle/engineering/integrations/github"
        />
        <IntegrationDirectoryRow
          icon={LinearIcon}
          title="Linear"
          detail="Nothing linked yet"
          href="/settings/circle/engineering/integrations/linear"
        />
        <IntegrationDirectoryRow
          icon={GranolaIcon}
          title="Granola"
          detail="Not connected to the workspace"
          href="/settings/workspace/integrations/granola"
          muted
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Installed app and MCP server">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          leading={appLogo}
          title="Hubble"
          detail="Version 4, installed on 28 Sept 2026"
          href="/settings/workspace/integrations/apps/install-hubble"
        />
        <IntegrationDirectoryRow
          leading={serverTile}
          title="Linear"
          detail="mcp.linear.app · 3 of 4 tools on"
          href="/settings/workspace/integrations/mcp/connector-linear"
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Needs review">
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class={LIST}>
        <IntegrationDirectoryRow
          leading={appLogo}
          title="Hubble"
          detail="Needs review: a new version asks for more access"
          tone="warning"
          href="/settings/workspace/integrations/apps/install-hubble"
        />
      </div>
    </div>
  </div>
</Story>

<Story name="Narrow, long names">
  <div class="max-w-[360px] bg-background p-4 text-foreground">
    <div class={LIST}>
      <IntegrationDirectoryRow
        leading={serverTile}
        title="Quarterly planning and release coordination server"
        detail="mcp.planning.internal.example.com · 12 of 40 tools on"
        href="/settings/workspace/integrations/mcp/connector-long"
      />
    </div>
  </div>
</Story>
