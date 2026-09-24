<script module lang="ts">
  import type { WorkspaceLinearTeam } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConnectorHistorySelect from "$lib/components/ui/settings/parts/circle/ConnectorHistorySelect.svelte";
  import LinearTeamList from "$lib/components/ui/settings/parts/circle/LinearTeamList.svelte";
  import IntegrationSection from "./IntegrationSection.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Integration section",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";

  const TEAMS = [
    { id: "team-core", key: "CORE", name: "Core platform", color: "#773aed", icon: null },
    { id: "team-growth", key: "GRW", name: "Growth", color: "#2dd4bf", icon: null },
    { id: "team-design", key: "DSG", name: "Design", color: null, icon: null },
  ] satisfies WorkspaceLinearTeam[];

  const LINKED = new Set(["team-core"]);
</script>

{#snippet teamList(status: "loading" | "failed" | "ready", rows: readonly WorkspaceLinearTeam[])}
  <LinearTeamList
    teams={rows}
    linkedTeamIds={LINKED}
    isPending={() => false}
    {status}
    linkScope="circle"
    chrome="bare"
    linkState={(externalId) => ({
      linked: LINKED.has(externalId),
      everyone: false,
      commentBack: true,
    })}
    importFor={() => undefined}
    historyDays={90}
    paid
    ontoggle={() => undefined}
    oncommentback={() => undefined}
    onhistorydays={() => undefined}
    onretry={() => undefined}
  />
{/snippet}

<Story name="Teams loading">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection
        title="In this circle"
        description="Issues and comments from linked teams are read into this circle"
      >
        {@render teamList("loading", TEAMS)}
      </IntegrationSection>
    </div>
  </div>
</Story>

<Story name="Teams failed to load">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection
        title="In this circle"
        description="Issues and comments from linked teams are read into this circle"
      >
        {@render teamList("failed", TEAMS)}
      </IntegrationSection>
    </div>
  </div>
</Story>

<Story name="No teams yet">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection
        title="In this circle"
        description="Issues and comments from linked teams are read into this circle"
      >
        {@render teamList("ready", [])}
      </IntegrationSection>
    </div>
  </div>
</Story>

<Story name="Teams with a count and history">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection
        title="In this circle"
        description="Issues and comments from linked teams are read into this circle"
      >
        {#snippet aside()}
          <p class="text-xs leading-tight tabular-nums text-muted-foreground">1 of 3 linked</p>
          <ConnectorHistorySelect value={90} paid onchange={() => undefined} />
        {/snippet}
        {@render teamList("ready", TEAMS)}
      </IntegrationSection>
    </div>
  </div>
</Story>

<Story name="Without a description">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection title="For everyone">
        {@render teamList("ready", TEAMS)}
      </IntegrationSection>
    </div>
  </div>
</Story>

<Story name="Sentence body">
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection title="Disconnect">
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p class="min-w-0 flex-1 basis-64 text-[13px] text-muted-foreground">
            Links and imported memory stay; nothing new comes in until you reconnect.
          </p>
          <Button
            variant="outline"
            size="sm"
            class="h-8 shrink-0 rounded-md px-3 text-[13px] text-destructive hover:text-destructive"
          >
            Disconnect
          </Button>
        </div>
      </IntegrationSection>
    </div>
  </div>
</Story>
