<script lang="ts">
  import type { ChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import type { ChatImportLatestRow } from "$lib/components/chatImport/types";
  import type { LatestImportView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import HomeCardFailed from "$lib/components/chatImport/home/HomeCardFailed.svelte";
  import HomeCardProgress from "$lib/components/chatImport/home/HomeCardProgress.svelte";
  import { homeCardTitle } from "$lib/components/chatImport/home/importStage";
  import { wizardSegment } from "$lib/components/chatImport/wizardSteps";

  interface Props {
    row: ChatImportLatestRow;
    view: LatestImportView;
    actions: ChatImportActions;
    onStartOver: () => void;
    onAddBot?: () => void;
    onUploadExport?: () => void;
  }

  const { row, view, actions, onStartOver, onAddBot, onUploadExport }: Props = $props();

  const stage = $derived(view.kind === "stage" ? view.view : null);
  const nextStep = $derived(
    view.kind === "setup"
      ? wizardSegment(view.step).pipe(
          Option.map(({ label }) => m.settings_imports_setup_next_step({ step: label })),
          Option.getOrNull,
        )
      : null,
  );
</script>

{#if view.kind === "setup"}
  <div class="flex flex-col gap-0.5 text-[13px] leading-5">
    <p class="font-medium">{m.settings_imports_setup_status()}</p>
    {#if nextStep}
      <p class="text-muted-foreground">{nextStep}</p>
    {/if}
  </div>
{:else if view.kind === "cancelled"}
  <div class="flex flex-col gap-0.5 text-[13px] leading-5">
    <p class="font-medium">{m.settings_imports_cancelled_status()}</p>
    <p class="text-muted-foreground">{m.settings_imports_cancelled_detail()}</p>
  </div>
{:else if stage?.kind === "failed"}
  <HomeCardFailed
    view={stage}
    needsReconnect={Option.contains(actions.retryNeedsReconnect, row.id)}
    retrying={actions.isPending("retry")}
    startingOver={actions.isPending("startOver")}
    onRetry={() => actions.retry(row.id)}
    {onStartOver}
    addingBot={actions.isPending("reconnectDiscord")}
    {onAddBot}
    {onUploadExport}
  />
{:else if stage?.kind === "awaitingExport" || stage?.kind === "uploading"}
  <div class="flex flex-col gap-0.5 text-[13px] leading-5">
    <p class="font-medium">{homeCardTitle(stage)}</p>
    <p class="text-pretty text-muted-foreground">
      {m.settings_imports_awaiting_export_detail({ provider: row.provider })}
    </p>
  </div>
{:else if stage?.kind === "done"}
  <p class="text-[13px] font-medium leading-5">{homeCardTitle(stage)}</p>
{:else if stage}
  <div class="flex flex-col gap-1.5">
    <p class="text-[13px] font-medium leading-5">{homeCardTitle(stage)}</p>
    <HomeCardProgress view={stage} />
  </div>
{/if}
