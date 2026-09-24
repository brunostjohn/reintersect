<script module lang="ts">
  import type { WorkspaceGranolaFolder } from "@reintersect/effect/schema";
  import type { ComponentProps } from "svelte";
  import type { ConnectorImportRow } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type { GranolaCircleOption, GranolaFolderChoice } from "./useGranolaConnect.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GranolaConnectDialog from "./GranolaConnectDialog.svelte";
  import { GRANOLA_KEY_REJECTED_LINE } from "./useGranolaConnect.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Granola",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";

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
    fol_standups: {
      everyone: false,
      circleIds: new Set(["circle-platform", "circle-growth"]),
    },
  };

  const noChoices = () => NO_CHOICE;
  const madeChoices = (folderId: string) => CHOICES[folderId] ?? NO_CHOICE;
  const nothingSaving = () => false;
  const savingCalls = (folderId: string) => folderId === "fol_calls";

  const DAY_MS = 24 * 60 * 60 * 1000;
  const CREATED_AT = Date.UTC(2026, 8, 17, 9, 0, 0);

  interface ImportOptions {
    readonly status: ConnectorImportRow["status"];
    readonly imported?: number;
  }

  const importFor =
    ({ status, imported = 0 }: ImportOptions) =>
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
            finishedAt: status === "running" || status === "pending" ? null : CREATED_AT,
            createdAt: CREATED_AT,
            updatedAt: CREATED_AT,
          };

  const BASE = {
    open: true,
    step: "key",
    verifying: false,
    keyError: null,
    folders: [],
    foldersStatus: "ready",
    everything: false,
    circles: CIRCLES,
    choiceFor: noChoices,
    isSaving: nothingSaving,
    importFor: () => undefined,
    historyDays: 90,
    paid: true,
    onhistorydays: () => undefined,
    registering: false,
    syncOutcome: null,
    syncError: null,
    onOpenChange: () => undefined,
    onVerify: () => undefined,
    onRetryFolders: () => undefined,
    onChoose: () => undefined,
    onContinue: () => undefined,
    onRegister: () => undefined,
    onDone: () => undefined,
  } satisfies ComponentProps<typeof GranolaConnectDialog>;
</script>

<Story name="Key, nothing pasted yet">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} />
</Story>

<Story name="Key, checking with Granola">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} verifying />
</Story>

<Story name="Key, rejected by Granola">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} keyError={GRANOLA_KEY_REJECTED_LINE} />
</Story>

<Story name="Folders, loading">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} step="folders" foldersStatus="loading" />
</Story>

<Story name="Folders, none to show">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} step="folders" />
</Story>

<Story name="Folders, choices made">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} step="folders" folders={FOLDERS} choiceFor={madeChoices} />
</Story>

<Story name="Folders importing">
  <div class={FRAME}></div>
  <GranolaConnectDialog
    {...BASE}
    step="folders"
    folders={FOLDERS}
    choiceFor={madeChoices}
    importFor={importFor({ status: "running", imported: 9 })}
  />
</Story>

<Story name="Folders, paid plan needed">
  <div class={FRAME}></div>
  <GranolaConnectDialog
    {...BASE}
    step="folders"
    folders={FOLDERS}
    choiceFor={madeChoices}
    importFor={importFor({ status: "skipped_unpaid" })}
  />
</Story>

<Story name="Folders, saving a choice">
  <div class={FRAME}></div>
  <GranolaConnectDialog
    {...BASE}
    step="folders"
    folders={FOLDERS}
    choiceFor={madeChoices}
    isSaving={savingCalls}
  />
</Story>

<Story name="Sync, ready to turn on">
  <div class={FRAME}></div>
  <GranolaConnectDialog {...BASE} step="sync" folders={FOLDERS} choiceFor={madeChoices} />
</Story>

<Story name="Sync, instant sync on">
  <div class={FRAME}></div>
  <GranolaConnectDialog
    {...BASE}
    step="sync"
    folders={FOLDERS}
    choiceFor={madeChoices}
    syncOutcome="registered"
  />
</Story>

<Story name="Sync, polling because of the plan">
  <div class={FRAME}></div>
  <GranolaConnectDialog
    {...BASE}
    step="sync"
    folders={FOLDERS}
    choiceFor={madeChoices}
    syncOutcome="plan"
  />
</Story>
