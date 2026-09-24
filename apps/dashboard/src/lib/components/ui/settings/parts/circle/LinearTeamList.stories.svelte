<script module lang="ts">
  import type { WorkspaceLinearTeam } from "@reintersect/effect/schema";
  import type { ConnectorImportRow } from "./connectorRows";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import LinearTeamList from "./LinearTeamList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connectors",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";

  const TEAMS = [
    { id: "linear-team-1", key: "PLT", name: "Platform", color: "#5E6AD2", icon: "Rocket" },
    { id: "linear-team-2", key: "DES", name: "Design systems", color: "#BB87FC", icon: "palette" },
    { id: "linear-team-3", key: "GRW", name: "Growth", color: "#27AE60", icon: "📈" },
    { id: "linear-team-4", key: "MOB", name: "Mobile", color: "#F2994A", icon: ":rocket:" },
    { id: "linear-team-5", key: "SEC", name: "Security", color: "#EB5757", icon: "Astrolabe" },
    { id: "linear-team-6", key: "DAT", name: "Data", color: "#26B5CE", icon: "Database" },
    { id: "linear-team-7", key: "SUP", name: "Support", color: null, icon: null },
  ];

  const MANY_TEAMS = [
    ...TEAMS,
    { id: "linear-team-8", key: "INF", name: "Infrastructure", color: "#F2994A", icon: "Server" },
    { id: "linear-team-9", key: "MKT", name: "Marketing", color: "#EB5757", icon: "Megaphone" },
    { id: "linear-team-10", key: "REV", name: "Revenue", color: "#27AE60", icon: "Money" },
    { id: "linear-team-11", key: "OPS", name: "Operations", color: "#5E6AD2", icon: "gear" },
    { id: "linear-team-12", key: "RES", name: "Research", color: "#26B5CE", icon: "Beaker" },
  ];

  const NONE = new Set<string>();
  const ONE_LINKED = new Set(["linear-team-1"]);
  const TWO_LINKED = new Set(["linear-team-1", "linear-team-3"]);
  const MIXED_LINKED = new Set(["linear-team-1", "linear-team-3", "linear-team-5"]);
  const MANY_LINKED = new Set(["linear-team-8", "linear-team-11"]);
  const WORKSPACE_LINKED = new Set(["linear-team-2"]);

  const DAY_MS = 24 * 60 * 60 * 1000;
  const CREATED_AT = Date.UTC(2026, 8, 17, 9, 0, 0);

  interface LinkStateOptions {
    readonly linked: ReadonlySet<string>;
    readonly everyone?: ReadonlySet<string>;
    readonly commentBack?: boolean;
  }

  interface ImportOptions {
    readonly status: ConnectorImportRow["status"];
    readonly imported?: number;
    readonly error?: string | null;
    readonly sinceDays?: number;
  }

  interface ListOptions {
    readonly teams?: readonly WorkspaceLinearTeam[];
    readonly linkedIds?: ReadonlySet<string>;
    readonly link?: LinkStateOptions;
    readonly status?: "loading" | "failed" | "ready";
    readonly linkScope?: "circle" | "workspace";
    readonly pendingId?: string;
    readonly importing?: ImportOptions;
  }

  const linkStateFor =
    ({ linked, everyone = NONE, commentBack = true }: LinkStateOptions) =>
    (externalId: string) => ({
      linked: linked.has(externalId),
      everyone: everyone.has(externalId),
      commentBack,
    });

  const importFor =
    ({ status, imported = 0, error = null, sinceDays = 90 }: ImportOptions) =>
    (externalId: string): ConnectorImportRow | undefined =>
      TWO_LINKED.has(externalId)
        ? {
            id: `import-${externalId}`,
            organizationId: "org-acme",
            provider: "Linear",
            externalId,
            teamId: "circle-platform",
            sinceAt: CREATED_AT - sinceDays * DAY_MS,
            status,
            imported,
            total: null,
            runId: `run-${externalId}`,
            cursor: null,
            error,
            startedAt: CREATED_AT,
            finishedAt: status === "running" || status === "pending" ? null : CREATED_AT,
            createdAt: CREATED_AT,
            updatedAt: CREATED_AT,
          }
        : undefined;
</script>

{#snippet list(options: ListOptions)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <LinearTeamList
        teams={options.teams ?? TEAMS}
        linkedTeamIds={options.linkedIds ?? options.link?.linked ?? NONE}
        isPending={(externalId) => externalId === options.pendingId}
        status={options.status ?? "ready"}
        linkScope={options.linkScope ?? "circle"}
        linkState={linkStateFor(options.link ?? { linked: NONE })}
        importFor={options.importing === undefined
          ? () => undefined
          : importFor(options.importing)}
        historyDays={90}
        paid
        ontoggle={() => undefined}
        oncommentback={() => undefined}
        onhistorydays={() => undefined}
        onretry={() => undefined}
      />
    </div>
  </div>
{/snippet}

<Story name="Loading">{@render list({ status: "loading" })}</Story>

<Story name="Failed to load">{@render list({ status: "failed" })}</Story>

<Story name="No teams">{@render list({ teams: [] })}</Story>

<Story name="None linked">{@render list({})}</Story>

<Story name="Two linked">{@render list({ link: { linked: TWO_LINKED } })}</Story>

<Story name="One saving">
  {@render list({ link: { linked: ONE_LINKED }, pendingId: "linear-team-2" })}
</Story>

<Story name="Many teams">
  {@render list({ teams: MANY_TEAMS, link: { linked: MANY_LINKED } })}
</Story>

<Story name="Linked for everyone">
  {@render list({ link: { linked: ONE_LINKED, everyone: WORKSPACE_LINKED } })}
</Story>

<Story name="Comment back off">
  {@render list({ link: { linked: TWO_LINKED, commentBack: false } })}
</Story>

<Story name="Workspace scope">
  {@render list({
    linkedIds: TWO_LINKED,
    link: { linked: NONE, everyone: TWO_LINKED },
    linkScope: "workspace",
  })}
</Story>

<Story name="Importing">
  {@render list({
    link: { linked: TWO_LINKED },
    importing: { status: "running", imported: 42 },
  })}
</Story>

<Story name="Imported">
  {@render list({ link: { linked: TWO_LINKED }, importing: { status: "done", imported: 128 } })}
</Story>

<Story name="Teams with and without imports">
  {@render list({
    link: { linked: MIXED_LINKED },
    importing: { status: "done", imported: 440 },
  })}
</Story>

<Story name="History needs a paid plan">
  {@render list({ link: { linked: TWO_LINKED }, importing: { status: "skipped_unpaid" } })}
</Story>

<Story name="Import failed">
  {@render list({
    link: { linked: TWO_LINKED },
    importing: { status: "failed", imported: 18, error: "not_connected" },
  })}
</Story>
