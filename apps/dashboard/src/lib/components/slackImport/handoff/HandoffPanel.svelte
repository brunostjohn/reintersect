<script lang="ts">
  import type { SlackStepPanelProps } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { onMount } from "svelte";
  import { analytics } from "$lib/analytics";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import { DEFER_EXPORT, START_IMPORT_CTA } from "$lib/components/slackImport/copy";
  import ExportInstructions from "$lib/components/slackImport/handoff/ExportInstructions.svelte";
  import { handoffSummary } from "$lib/components/slackImport/handoff/handoffSummary";
  import StatusLine from "$lib/components/slackImport/StatusLine.svelte";
  import ExportDropZone from "$lib/components/slackImport/upload/ExportDropZone.svelte";
  import { exportUploads } from "$lib/components/slackImport/upload/exportUploads.svelte";
  import KeepExportSwitch from "$lib/components/slackImport/upload/KeepExportSwitch.svelte";
  import { exportReadyToStart } from "$lib/components/slackImport/upload/slackExportClient";

  interface Props extends SlackStepPanelProps {}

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

  const defer = () => {
    analytics.capture("slack_import_export_deferred", { entry: "handoff" });
    void flow.continue();
  };
</script>

{#if row}
  <div class="flex flex-col gap-6">
    <section
      class="rounded-xl border border-border/70 px-4 py-3 sm:px-5"
      aria-label={m.slack_import_handoff_summary_label()}
    >
      <ul class="flex flex-col gap-1 text-[13px] leading-5">
        {#each summary as line (line.key)}
          <StatusLine status={line.status}>{line.text}</StatusLine>
        {/each}
      </ul>
    </section>

    {#if row.source === "oauth"}
      <ExportInstructions slackTeamDomain={row.slackTeamDomain} windowDays={row.windowDays} />
      <ExportDropZone importId={row.id} />
      <p class="text-pretty text-xs text-muted-foreground">{m.slack_import_handoff_background()}</p>
    {:else}
      <KeepExportSwitch importId={row.id} keepExport={row.keepExport} />
    {/if}
  </div>

  {#if row.source === "oauth"}
    <StepActions
      primaryLabel={START_IMPORT_CTA}
      onPrimary={() => void flow.continue()}
      primaryDisabled={!ready}
      skippable
      skipLabel={DEFER_EXPORT}
      onSkip={defer}
    />
  {:else}
    <StepActions onPrimary={() => void flow.continue()} />
  {/if}
{/if}
