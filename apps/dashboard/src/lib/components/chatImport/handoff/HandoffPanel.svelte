<script lang="ts">
  import type {
    ChatImportProvider,
    ChatImportStepPanelProps,
  } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Progress } from "@reintersect/ui";
  import { Array } from "effect";
  import { onMount } from "svelte";
  import { analytics } from "$lib/analytics";
  import ExportInstructions from "$lib/components/chatImport/handoff/ExportInstructions.svelte";
  import { handoffSummary } from "$lib/components/chatImport/handoff/handoffSummary";
  import { historySource } from "$lib/components/chatImport/home/importStage";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";
  import ExportDropZone from "$lib/components/chatImport/upload/ExportDropZone.svelte";
  import { exportUploads } from "$lib/components/chatImport/upload/exportUploads.svelte";
  import KeepExportSwitch from "$lib/components/chatImport/upload/KeepExportSwitch.svelte";
  import { exportReadyToStart } from "$lib/components/chatImport/upload/slackExportClient";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import { DEFER_EXPORT, START_IMPORT_CTA } from "./handoffCopy";

  interface Props extends ChatImportStepPanelProps {}

  const { importState }: Props = $props();

  const flow = useOnboardingFlow();

  onMount(() => importState.wantPeople());

  const row = $derived(importState.current);
  const confirmedGroups = $derived(Array.filter(importState.groups, (group) => group.confirmed));
  const channelCount = $derived(
    Array.reduce(confirmedGroups, 0, (total, group) => total + group.channels.length),
  );
  const alreadyHere = $derived(
    importState.peopleLoading
      ? null
      : Array.filter(importState.people, (person) => person.inviteStatus === "alreadyMember")
          .length,
  );
  const uploading = $derived(row ? exportUploads.busyFor(row.id) : false);
  const summary = $derived(
    row
      ? handoffSummary({
          row,
          circles: confirmedGroups.length,
          channels: channelCount,
          alreadyHere,
          exportParts: importState.exportParts,
          uploading,
        })
      : [],
  );
  const ready = $derived(
    row
      ? exportReadyToStart({
          importId: row.id,
          exportParts: importState.exportParts,
          uploading,
        })
      : false,
  );
  const crawling = $derived(
    row
      ? historySource(row) === "server" &&
          row.messagesStatus !== "completed" &&
          row.historyChannelsTotal > 0
      : false,
  );
  const uploadsExport = $derived(row?.source === "oauth" && row.provider === "slack");
  const settled = $derived(
    Array.every(summary, (line) => line.status === "done" || line.status === "skipped"),
  );
  const botNote = $derived.by(() => {
    if (!settled) return m.chat_import_handoff_background_discord();

    return (row?.botLeftAt ?? null) !== null
      ? m.chat_import_handoff_done_discord_bot_left()
      : m.chat_import_handoff_done_discord();
  });

  const defer = (provider: ChatImportProvider) => {
    analytics.capture("import_export_deferred", { provider, entry: "handoff" });
    void flow.continue();
  };
</script>

{#if row}
  <div class="flex flex-col gap-6">
    <section
      class="flex flex-col gap-3 rounded-xl border border-border/70 px-4 py-3 sm:px-5"
      aria-label={m.chat_import_handoff_summary_label()}
    >
      <ul class="flex flex-col gap-1 text-[13px] leading-5">
        {#each summary as line (line.key)}
          <StatusLine status={line.status}>{line.text}</StatusLine>
          {#if line.key === "history" && crawling}
            <li class="pb-1 pl-6 pt-0.5">
              <Progress
                value={row.historyChannelsDone}
                max={row.historyChannelsTotal}
                class="h-1 bg-muted"
                aria-label={m.chat_import_progress_history_label()}
              />
            </li>
          {/if}
        {/each}
      </ul>
    </section>

    {#if uploadsExport}
      <ExportInstructions
        sourceWorkspaceDomain={row.sourceWorkspaceDomain}
        windowDays={row.windowDays}
      />
      <ExportDropZone importId={row.id} />
      <p class="text-pretty text-xs text-muted-foreground">{m.chat_import_handoff_background()}</p>
    {:else if row.source === "oauth"}
      <p class="text-pretty text-xs text-muted-foreground">{botNote}</p>
    {:else}
      <KeepExportSwitch importId={row.id} keepExport={row.keepExport} />
    {/if}
  </div>

  {#if uploadsExport}
    <StepActions
      primaryLabel={START_IMPORT_CTA}
      onPrimary={() => void flow.continue()}
      primaryDisabled={!ready}
      skippable
      skipLabel={DEFER_EXPORT}
      onSkip={() => defer(row.provider)}
    />
  {:else}
    <StepActions onPrimary={() => void flow.continue()} />
  {/if}
{/if}
