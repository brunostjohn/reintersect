<script module lang="ts">
  import type { HomeCardView } from "$lib/components/slackImport/home/importStage";
  import type { LatestImportView } from "./types";
  import { Array } from "effect";

  const FINISH_PATH = "/settings/workspace/imports";
  const PRIMARY_CLASS =
    "h-8 rounded-md bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700";
  const SECONDARY_CLASS = "h-8 rounded-md px-3 text-[13px]";
  const ROW_CLASS = "px-4 py-3.5 sm:px-5";
  const HEADER_CLASS =
    "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4";
  const TEXT_ONLY_STAGES: ReadonlyArray<HomeCardView["kind"]> = [
    "done",
    "awaitingExport",
    "uploading",
  ];

  const hasRichStatus = (view: LatestImportView) =>
    view.kind === "stage" && !Array.contains(TEXT_ONLY_STAGES, view.view.kind);
</script>

<script lang="ts">
  import type { SlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import type { SlackImportLatestRow } from "$lib/components/slackImport/types";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding";
  import ImportConfirmDialog from "./ImportConfirmDialog.svelte";
  import ImportsPanel from "./ImportsPanel.svelte";
  import {
    importCounts,
    importMeta,
    importName,
    latestImportMode,
    latestImportView,
  } from "./importsView";
  import LatestImportStatus from "./LatestImportStatus.svelte";

  interface Props {
    row: SlackImportLatestRow | null;
    actions: SlackImportActions;
  }

  const { row, actions }: Props = $props();

  let cancelOpen = $state(false);

  const wizardPath = `${resolve("/onboarding/slack")}?from=settings`;

  const mode = $derived(latestImportMode(row));
  const view = $derived(row ? latestImportView(row) : null);
  const counts = $derived(row ? importCounts(row) : []);
  const richStatus = $derived(view ? hasRichStatus(view) : false);
  const startingOver = $derived(actions.isPending("startOver"));

  const rememberFinishPath = () => {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, FINISH_PATH);
  };

  const startOver = ({ id, source }: SlackImportLatestRow) => {
    rememberFinishPath();
    actions.startOver(id, { method: source, returnTo: wizardPath });
  };
</script>

<ImportsPanel id="settings-imports-slack" title={m.settings_imports_slack_heading()}>
  {#if row && view}
    <div class="flex flex-col divide-y divide-border/70">
      <header class="{ROW_CLASS} {HEADER_CLASS}">
        <div class="flex min-w-0 flex-1 items-center gap-2.5">
          {#if row.slackTeamIconUrl}
            <img
              src={row.slackTeamIconUrl}
              alt=""
              class="size-8 shrink-0 rounded-md border border-border/70 object-cover"
              width="32"
              height="32"
            >
          {:else}
            <span
              class="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/50"
            >
              <MessagesSquare class="size-4 text-muted-foreground" aria-hidden="true" />
            </span>
          {/if}
          <div class="flex min-w-0 flex-col">
            <p class="truncate text-[13px] font-medium leading-5">{importName(row)}</p>
            <p class="truncate text-[12px] text-muted-foreground">{importMeta(row)}</p>
          </div>
        </div>

        {#if row.status !== "failed"}
          <div class="flex shrink-0 flex-wrap items-center gap-2">
            {#if mode === "continue"}
              <Button
                href={wizardPath}
                size="sm"
                class={PRIMARY_CLASS}
                onclick={rememberFinishPath}
              >
                {m.slack_import_settings_continue()}
              </Button>
            {:else if mode === "progress"}
              <Button href={resolve("/")} variant="outline" size="sm" class={SECONDARY_CLASS}>
                {m.slack_import_settings_progress()}
              </Button>
            {:else if mode === "start"}
              <Button
                href={wizardPath}
                size="sm"
                class={PRIMARY_CLASS}
                onclick={rememberFinishPath}
              >
                {m.settings_imports_start_new_cta()}
              </Button>
            {:else}
              <Button
                size="sm"
                class={PRIMARY_CLASS}
                disabled={startingOver}
                aria-busy={startingOver}
                onclick={() => startOver(row)}
              >
                {m.settings_imports_start_new_cta()}
              </Button>
            {/if}

            {#if row.status === "active"}
              <Button
                variant="ghost"
                size="sm"
                class="{SECONDARY_CLASS} text-muted-foreground"
                disabled={actions.isPending("cancel")}
                onclick={() => (cancelOpen = true)}
              >
                {m.settings_imports_cancel_cta()}
              </Button>
            {/if}
          </div>
        {/if}
      </header>

      {#snippet countsLine()}
        <ul
          class="flex flex-wrap gap-x-1.5 text-[12px] leading-5 text-muted-foreground tabular-nums"
          aria-label={m.settings_imports_counts_label()}
        >
          {#each counts as count (count.id)}
            <li
              class="after:ml-1.5 after:text-muted-foreground/60 after:content-['·'] last:after:content-none"
            >
              {count.label}
            </li>
          {/each}
        </ul>
      {/snippet}

      <div class="{ROW_CLASS} flex flex-col gap-1">
        <LatestImportStatus {row} {view} {actions} onStartOver={() => startOver(row)} />

        {#if counts.length > 0 && !richStatus}
          {@render countsLine()}
        {/if}
      </div>

      {#if counts.length > 0 && richStatus}
        <div class={ROW_CLASS}>{@render countsLine()}</div>
      {/if}
    </div>

    <ImportConfirmDialog
      bind:open={cancelOpen}
      title={m.settings_imports_cancel_title()}
      description={m.settings_imports_cancel_description()}
      keepLabel={m.settings_imports_cancel_keep()}
      confirmLabel={m.settings_imports_cancel_cta()}
      onConfirm={() => actions.cancel(row.id)}
    />
  {:else}
    <div class="{ROW_CLASS} {HEADER_CLASS}">
      <div class="flex min-w-0 flex-col">
        <p class="text-[13px] font-medium leading-5">{m.slack_import_settings_title()}</p>
        <p class="text-pretty text-[12px] text-muted-foreground">
          {m.slack_import_settings_description()}
        </p>
      </div>
      <div class="shrink-0">
        <Button href={wizardPath} size="sm" class={PRIMARY_CLASS} onclick={rememberFinishPath}>
          {m.slack_import_settings_start()}
        </Button>
      </div>
    </div>
  {/if}
</ImportsPanel>
