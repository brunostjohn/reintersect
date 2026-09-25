<script lang="ts">
  import type { ConnectorHistoryDays, WorkspaceGranolaFolder } from "@reintersect/effect/schema";
  import type { ConnectorImportRow } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type {
    GranolaCircleOption,
    GranolaFolderChoice,
    GranolaFoldersStatus,
    GranolaFolderTarget,
  } from "$lib/components/ui/settings/parts/organisation/integrations/useGranolaConnect.svelte";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Folder from "@lucide/svelte/icons/folder";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
  import { Button, Dropdown, Skeleton, Switch } from "@reintersect/ui";
  import ConnectorHistorySelect from "$lib/components/ui/settings/parts/circle/ConnectorHistorySelect.svelte";
  import ConnectorImportProgress from "$lib/components/ui/settings/parts/circle/ConnectorImportProgress.svelte";
  import { orderByName } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import GranolaIcon from "$lib/components/ui/settings/parts/organisation/integrations/GranolaIcon.svelte";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";

  const SKELETON_ROWS = [0, 1, 2];

  interface Props {
    folders: readonly WorkspaceGranolaFolder[];
    status: GranolaFoldersStatus;
    scope: "workspace" | "circle";
    everything: boolean;
    circles: readonly GranolaCircleOption[];
    circleId?: string;
    choiceFor: (folderId: string) => GranolaFolderChoice;
    isSaving: (folderId: string) => boolean;
    importFor: (folderId: string) => ConnectorImportRow | undefined;
    historyDays: ConnectorHistoryDays;
    paid: boolean;
    onhistorydays: (days: ConnectorHistoryDays) => void;
    onChoose: (target: GranolaFolderTarget) => void;
    onretry: () => void;
    workspaceHref?: string;
    chrome?: "framed" | "bare";
  }

  const {
    folders,
    status,
    scope,
    everything,
    circles,
    circleId,
    choiceFor,
    isSaving,
    importFor,
    historyDays,
    paid,
    onhistorydays,
    onChoose,
    onretry,
    workspaceHref,
    chrome = "framed",
  }: Props = $props();

  const listId = $props.id();

  const ordered = $derived(orderByName(folders, (folder) => [folder.name]));
  const framed = $derived(chrome === "framed");
  const rowClass = $derived(framed ? "min-h-12 px-3 py-2" : "min-h-11 px-4 py-2 sm:px-5");
  const tileClass = $derived(framed ? "size-6" : "size-7");
  const messageClass = $derived(framed ? "px-3 py-3.5" : "px-4 py-4 sm:px-5");
  const controlSkeletonClass = $derived(scope === "circle" ? "h-6 w-11" : "h-8 w-24");

  const choiceLabel = (folderId: string) => {
    if (everything) return m.settings_workspace_granola_choice_included();

    const choice = choiceFor(folderId);
    if (choice.everyone) return m.settings_workspace_granola_choice_whole_workspace();
    if (choice.circleIds.size === 0) return m.common_labels_not_linked();
    if (choice.circleIds.size > 1) {
      return m.settings_workspace_granola_choice_circles({ count: choice.circleIds.size });
    }

    const [chosenCircleId] = [...choice.circleIds];

    return (
      circles.find((circle) => circle.id === chosenCircleId)?.name ??
      m.settings_workspace_granola_choice_circles({ count: 1 })
    );
  };
</script>

{#snippet audience(folder: WorkspaceGranolaFolder, saving: boolean)}
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="outline"
          size="sm"
          class="h-8 shrink-0 gap-1.5 rounded-full px-3 text-[13px] font-normal"
          disabled={everything || saving}
          aria-label={m.settings_workspace_granola_folder_audience_label({
            folderName: folder.name,
            choice: choiceLabel(folder.id),
          })}
        >
          {#if saving}
            <LoaderCircle class="size-3.5 animate-spin" />
          {/if}
          <span class="max-w-32 truncate">{choiceLabel(folder.id)}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content align="end" class="w-60">
      <Dropdown.CheckboxItem
        checked={choiceFor(folder.id).everyone}
        closeOnSelect={false}
        onCheckedChange={(chosen) => onChoose({ folderId: folder.id, circleId: null, chosen })}
      >
        {m.settings_workspace_granola_choice_whole_workspace()}
      </Dropdown.CheckboxItem>
      {#if circles.length > 0}
        <Dropdown.Separator />
        <Dropdown.Group>
          <Dropdown.GroupHeading
            class="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
          >
            {m.common_labels_circles()}
          </Dropdown.GroupHeading>
          {#each circles as circle (circle.id)}
            <Dropdown.CheckboxItem
              checked={choiceFor(folder.id).circleIds.has(circle.id)}
              closeOnSelect={false}
              onCheckedChange={(chosen) =>
                onChoose({ folderId: folder.id, circleId: circle.id, chosen })}
            >
              <span class="w-5 shrink-0 text-center leading-none" aria-hidden="true">
                {circle.emoji}
              </span>
              <span class="min-w-0 flex-1 truncate">{circle.name}</span>
            </Dropdown.CheckboxItem>
          {/each}
        </Dropdown.Group>
      {/if}
    </Dropdown.Content>
  </Dropdown.Root>
{/snippet}

{#snippet sharedWithEveryone()}
  {#if workspaceHref}
    <a
      href={workspaceHref}
      onclick={(event) => navigateWithinSettings(event, workspaceHref)}
      class="shrink-0 rounded-sm text-[11px] leading-tight text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {m.settings_workspace_granola_shared_with_everyone()}
    </a>
  {:else}
    <span class="shrink-0 text-[11px] leading-tight text-muted-foreground">
      {m.settings_workspace_granola_shared_with_everyone()}
    </span>
  {/if}
{/snippet}

{#snippet everythingRow()}
  {@const everythingImport = importFor(GRANOLA_WORKSPACE_FOLDER_ID)}
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 {rowClass}">
    <span
      class="flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground {tileClass}"
      aria-hidden="true"
    >
      <GranolaIcon class="size-3.5" />
    </span>
    <div class="min-w-0 flex-1">
      <label for="{listId}-everything" class="block cursor-pointer select-none">
        <span class="block text-[13px] font-medium leading-tight">
          {m.settings_workspace_granola_everything_title()}
        </span>
        <span class="mt-px block text-[11px] leading-tight text-muted-foreground">
          {m.settings_workspace_granola_everything_description()}
        </span>
      </label>
      {#if everythingImport}
        <ConnectorImportProgress row={everythingImport} class="mt-px" />
      {/if}
    </div>
    <Switch
      id="{listId}-everything"
      checked={everything}
      disabled={isSaving(GRANOLA_WORKSPACE_FOLDER_ID)}
      onCheckedChange={(chosen) =>
        onChoose({ folderId: GRANOLA_WORKSPACE_FOLDER_ID, circleId: null, chosen })}
    />
  </div>
{/snippet}

{#snippet folderRows()}
  {#if status === "loading"}
    <ul class="divide-y divide-border/60 border-t border-border/60">
      {#each SKELETON_ROWS as row (row)}
        <li class="flex items-center gap-3 {rowClass}">
          <Skeleton class="shrink-0 rounded-md {tileClass}" />
          <Skeleton class="h-3.5 w-36" />
          <Skeleton class="ml-auto shrink-0 rounded-full {controlSkeletonClass}" />
        </li>
      {/each}
    </ul>
  {:else if status === "failed"}
    <div class="border-t border-border/60 {messageClass}">
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_workspace_granola_folders_load_failed()}
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-1.5 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={onretry}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if folders.length === 0}
    <div class="border-t border-border/60 {messageClass}">
      <p class="text-[13px] leading-snug text-muted-foreground" role="status">
        {m.settings_workspace_granola_folders_empty()}
      </p>
    </div>
  {:else}
    <ul class="divide-y divide-border/60 border-t border-border/60">
      {#each ordered as folder (folder.id)}
        {@const choice = choiceFor(folder.id)}
        {@const shared = choice.everyone || (scope === "circle" && everything)}
        {@const saving = isSaving(folder.id)}
        {@const folderImport = importFor(folder.id)}
        <li
          class="flex flex-wrap items-center gap-x-3 gap-y-1 transition-colors hover:bg-muted/40 {rowClass}"
        >
          <span
            class="flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground {tileClass}"
            aria-hidden="true"
          >
            <Folder class="size-3.5" strokeWidth={1.75} />
          </span>
          <div class="min-w-0 flex-1">
            {#if scope === "circle" && !shared}
              <label
                for="{listId}-{folder.id}"
                class="block cursor-pointer select-none truncate text-[13px] leading-tight"
              >
                {folder.name}
              </label>
            {:else}
              <span class="block truncate text-[13px] leading-tight">{folder.name}</span>
            {/if}
            {#if folderImport}
              <ConnectorImportProgress row={folderImport} class="mt-px" />
            {/if}
          </div>
          {#if scope === "workspace"}
            {@render audience(folder, saving)}
          {:else if shared}
            {@render sharedWithEveryone()}
          {:else}
            <Switch
              id="{listId}-{folder.id}"
              aria-label={m.settings_workspace_granola_link_folder_label({ folderName: folder.name })}
              checked={circleId !== undefined && choice.circleIds.has(circleId)}
              disabled={saving || circleId === undefined}
              onCheckedChange={(chosen) =>
                onChoose({ folderId: folder.id, circleId: circleId ?? null, chosen })}
            />
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if framed}
  <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
    <p class="min-w-0 flex-1 basis-48 text-[11px] leading-snug text-muted-foreground">
      {m.settings_workspace_granola_history_description()}
    </p>
    <div class="ml-auto shrink-0">
      <ConnectorHistorySelect value={historyDays} {paid} onchange={onhistorydays} />
    </div>
  </div>
{/if}

<div class={framed ? "overflow-hidden rounded-xl border border-border/70" : "overflow-hidden"}>
  {#if scope === "workspace"}
    {@render everythingRow()}
  {/if}
  {#if framed}
    <div class="max-h-[min(46vh,19rem)] overflow-y-auto">
      {@render folderRows()}
    </div>
  {:else}
    {@render folderRows()}
  {/if}
</div>
