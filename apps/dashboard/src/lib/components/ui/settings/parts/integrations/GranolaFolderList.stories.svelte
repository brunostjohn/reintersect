<!-- biome-ignore-all lint/a11y/noHeaderScope: scope is a GranolaFolderList prop, not a table cell attribute -->
<script module lang="ts">
  import type { WorkspaceGranolaFolder } from "@reintersect/effect/schema";
  import type { ConnectorImportRow } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type {
    GranolaCircleOption,
    GranolaFolderChoice,
    GranolaFoldersStatus,
  } from "$lib/components/ui/settings/parts/organisation/integrations/useGranolaConnect.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GranolaFolderList from "./GranolaFolderList.svelte";
  import IntegrationSection from "./IntegrationSection.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Granola folders",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
  const WORKSPACE_HREF = "/settings/workspace/integrations/granola";

  const FOLDERS = [
    { id: "fol_design", name: "Design reviews", parentFolderId: null },
    { id: "fol_calls", name: "Customer calls", parentFolderId: null },
    { id: "fol_standups", name: "Weekly standups", parentFolderId: null },
    { id: "fol_hiring", name: "Hiring loops", parentFolderId: null },
  ] satisfies WorkspaceGranolaFolder[];

  const CIRCLES = [
    { id: "circle-platform", name: "Platform", emoji: "🛠" },
    { id: "circle-design", name: "Design", emoji: "🎨" },
    { id: "circle-growth", name: "Growth", emoji: "📈" },
  ] satisfies GranolaCircleOption[];

  const NO_CHOICE = { everyone: false, circleIds: new Set<string>() } satisfies GranolaFolderChoice;

  const CHOICES: Record<string, GranolaFolderChoice> = {
    fol_design: { everyone: false, circleIds: new Set(["circle-design"]) },
    fol_calls: { everyone: true, circleIds: new Set<string>() },
    fol_standups: { everyone: false, circleIds: new Set(["circle-platform", "circle-growth"]) },
  };

  const DAY_MS = 24 * 60 * 60 * 1000;
  const CREATED_AT = Date.UTC(2026, 8, 17, 9, 0, 0);

  const noChoices = () => NO_CHOICE;
  const madeChoices = (folderId: string) => CHOICES[folderId] ?? NO_CHOICE;

  const importFor =
    (status: ConnectorImportRow["status"], imported: number) =>
    (folderId: string): ConnectorImportRow | undefined =>
      CHOICES[folderId] === undefined
        ? undefined
        : {
            id: `import-${folderId}`,
            organizationId: "org-acme",
            provider: "Granola",
            externalId: folderId,
            teamId: null,
            sinceAt: CREATED_AT - 90 * DAY_MS,
            status,
            imported,
            total: null,
            runId: `run-${folderId}`,
            cursor: null,
            error: null,
            startedAt: CREATED_AT,
            finishedAt: status === "running" ? null : CREATED_AT,
            createdAt: CREATED_AT,
            updatedAt: CREATED_AT,
          };

  interface ListOptions {
    readonly folders?: readonly WorkspaceGranolaFolder[];
    readonly status?: GranolaFoldersStatus;
    readonly scope?: "workspace" | "circle";
    readonly everything?: boolean;
    readonly choices?: (folderId: string) => GranolaFolderChoice;
    readonly savingId?: string;
    readonly importing?: ConnectorImportRow["status"];
    readonly paid?: boolean;
    readonly section?: string;
  }
</script>

{#snippet folderList(options: ListOptions)}
  <GranolaFolderList
    folders={options.folders ?? FOLDERS}
    status={options.status ?? "ready"}
    scope={options.scope ?? "workspace"}
    everything={options.everything ?? false}
    circles={CIRCLES}
    circleId={options.scope === "circle" ? "circle-design" : undefined}
    choiceFor={options.choices ?? noChoices}
    isSaving={(folderId) => folderId === options.savingId}
    importFor={options.importing === undefined
      ? () => undefined
      : importFor(options.importing, 42)}
    historyDays={options.paid === false ? 30 : 90}
    paid={options.paid ?? true}
    onhistorydays={() => undefined}
    onChoose={() => undefined}
    onretry={() => undefined}
    workspaceHref={WORKSPACE_HREF}
    chrome={options.section === undefined ? "framed" : "bare"}
  />
{/snippet}

{#snippet list(options: ListOptions)}
  <div class={FRAME}>
    <div class={COLUMN}>
      {#if options.section}
        <IntegrationSection title={options.section}>
          {@render folderList(options)}
        </IntegrationSection>
      {:else}
        {@render folderList(options)}
      {/if}
    </div>
  </div>
{/snippet}

<Story name="Workspace, loading">{@render list({ status: "loading" })}</Story>

<Story name="Workspace, failed to load">{@render list({ status: "failed" })}</Story>

<Story name="Workspace, no folders">{@render list({ folders: [] })}</Story>

<Story name="Workspace, nothing chosen">{@render list({})}</Story>

<Story name="Workspace, choices made">{@render list({ choices: madeChoices })}</Story>

<Story name="Workspace, free plan">{@render list({ choices: madeChoices, paid: false })}</Story>

<Story name="Workspace, everything on">
  {@render list({ choices: madeChoices, everything: true })}
</Story>

<Story name="Workspace, saving a choice">
  {@render list({ choices: madeChoices, savingId: "fol_calls" })}
</Story>

<Story name="Workspace, importing">
  {@render list({ choices: madeChoices, importing: "running" })}
</Story>

<Story name="Workspace page section">
  {@render list({ choices: madeChoices, section: "For everyone" })}
</Story>

<Story name="Workspace page section, imported">
  {@render list({ choices: madeChoices, importing: "done", section: "For everyone" })}
</Story>

<Story name="Circle, loading">
  {@render list({ scope: "circle", status: "loading", section: "In this circle" })}
</Story>

<Story name="Circle, failed to load">
  {@render list({ scope: "circle", status: "failed", section: "In this circle" })}
</Story>

<Story name="Circle, no folders">
  {@render list({ scope: "circle", folders: [], section: "In this circle" })}
</Story>

<Story name="Circle, nothing linked">
  {@render list({ scope: "circle", section: "In this circle" })}
</Story>

<Story name="Circle, linked and shared">
  {@render list({ scope: "circle", choices: madeChoices, section: "In this circle" })}
</Story>

<Story name="Circle, everything shared">
  {@render list({
    scope: "circle",
    choices: madeChoices,
    everything: true,
    section: "In this circle",
  })}
</Story>

<Story name="Circle, importing">
  {@render list({
    scope: "circle",
    choices: madeChoices,
    importing: "done",
    section: "In this circle",
  })}
</Story>
