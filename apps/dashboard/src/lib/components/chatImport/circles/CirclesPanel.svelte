<script lang="ts">
  import type { ChatImportReviewableStepPanelProps } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import SnapshotWorking from "$lib/components/chatImport/connect/SnapshotWorking.svelte";
  import {
    RECONNECT_SCOPE_CTA,
    RECONNECT_SCOPE_HINT,
    RECONNECT_SCOPE_LINE,
    START_OVER_CTA,
  } from "$lib/components/chatImport/failureCopy";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { IMPORT_WIZARD_PATHS } from "$lib/components/onboarding/steps";
  import { useZeroQuery } from "$lib/components/zero";
  import CirclesCreationFailed from "./CirclesCreationFailed.svelte";
  import CirclesWorkbench from "./CirclesWorkbench.svelte";
  import { circleDisplayName } from "./circleDraftGroup";
  import {
    CIRCLES_CREATING_LINE,
    createCirclesLabel,
    PROPOSAL_EXHAUSTED_HINT,
    PROPOSAL_EXHAUSTED_LINE,
    PROPOSAL_FAILED_HINT,
    PROPOSAL_FAILED_LINE,
  } from "./circlesCopy";
  import { CirclesDraft } from "./circlesDraft.svelte";
  import { circlesStepView, showsWorkbench } from "./circlesStepView";
  import { createBlockers } from "./createBlockers";
  import { existingCirclesOf } from "./existingCircles";
  import { sourceCopyFor } from "./sourceCopy";
  import WidenDialog from "./WidenDialog.svelte";
  import WorkbenchFooter from "./WorkbenchFooter.svelte";
  import { dismissUndoToast } from "./workbenchActions";

  interface Props extends ChatImportReviewableStepPanelProps {
    connectNotes?: boolean;
  }

  const {
    importState,
    actions,
    reviewing,
    onBack,
    onContinue,
    connectNotes = false,
  }: Props = $props();

  const NOTICE_CLASS = "flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 sm:px-5";

  const draft = new CirclesDraft(() => ({
    groups: importState.groups,
    channels: importState.channels,
    windowDays: importState.current?.windowDays ?? 0,
    chat: importState.current?.historyMode === "chat",
  }));

  const row = $derived(importState.current);
  const chat = $derived(row?.historyMode === "chat");
  const circlesQuery = useZeroQuery(() => (chat ? queries.circles.myCircles() : undefined));
  const existingCircles = $derived(
    existingCirclesOf({ memberships: circlesQuery.current ?? [], groups: importState.groups }),
  );
  const view = $derived(circlesStepView({ row, reviewing, channels: importState.channels.length }));
  const exhausted = $derived(
    Option.exists(actions.proposalRetriesExhausted, (importId) => importId === row?.id),
  );
  const copy = $derived(row ? sourceCopyFor(row.provider, row.source) : undefined);
  const blockers = $derived(copy ? createBlockers(draft.overview, copy) : []);
  const settingsSearch = $derived(
    page.url.searchParams.get("from") === "settings" ? "?from=settings" : "",
  );

  let wideningGeneral = $state(false);

  const general = $derived(Option.getOrUndefined(draft.overview.general));

  const submit = () => {
    if (!row) return;

    dismissUndoToast();
    actions.confirmCircles(row.id, draft.overview.confirmation);
  };

  const confirm = () => {
    if (Option.isSome(draft.overview.generalToWiden)) wideningGeneral = true;
    else submit();
  };

  const widenGeneral = () => {
    if (general) draft.widen(general.key);
    submit();
  };

  const retry = () => {
    if (!row) return;

    actions.retryProposal(row.id);
  };

  const restart = () => {
    if (!row) return;

    actions.restart(row.id, {
      provider: row.provider,
      method: row.source,
      returnTo: `${resolve(IMPORT_WIZARD_PATHS[row.provider])}${settingsSearch}`,
    });
  };
</script>

{#if row && showsWorkbench(view)}
  <CirclesWorkbench
    {draft}
    provider={row.provider}
    method={row.source}
    editable={view === "reviewing"}
    windowDays={row.windowDays}
    {connectNotes}
    {chat}
    {existingCircles}
  />

  {#if view === "created"}
    <WorkbenchFooter primaryLabel={m.common_actions_continue()} onPrimary={onContinue} {onBack} />
  {:else}
    <WorkbenchFooter
      primaryLabel={createCirclesLabel(draft.overview.createCount)}
      onPrimary={confirm}
      primaryDisabled={!(draft.overview.valid && draft.overview.withinLimits)}
      primaryLoading={actions.isPending("confirmCircles")}
      {onBack}
      notes={blockers}
      bulkBarOpen={draft.selection.size > 0}
    />

    <WidenDialog
      bind:open={wideningGeneral}
      circle={general ? circleDisplayName(general) : ""}
      channels={general?.privateSources ?? []}
      general
      note={copy?.widenNote}
      onConfirm={widenGeneral}
    />
  {/if}
{:else if view === "creating"}
  <div
    class="rounded-xl border border-border/70 px-4 py-4 sm:px-5"
    role="status"
    aria-live="polite"
  >
    <ul class="flex flex-col text-[13px] leading-5">
      <StatusLine status="pending">{CIRCLES_CREATING_LINE}</StatusLine>
    </ul>
  </div>

  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if view === "creationFailed" && row}
  <CirclesCreationFailed {row} {actions} {onBack} />
{:else if view === "reconnect"}
  <div class={NOTICE_CLASS} role="alert">
    <p class="text-pretty text-[13px] leading-5">{RECONNECT_SCOPE_LINE}</p>
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">{RECONNECT_SCOPE_HINT}</p>
  </div>

  <StepActions
    primaryLabel={RECONNECT_SCOPE_CTA}
    onPrimary={restart}
    primaryLoading={actions.isPending("restart")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if view === "proposing"}
  <SnapshotWorking
    organizationId={row?.organizationId ?? null}
    teamName={row?.sourceWorkspaceName ?? null}
    teamIconUrl={row?.sourceWorkspaceIconUrl ?? null}
    channelCount={row?.channelCount ?? 0}
    personCount={row?.personCount ?? 0}
    proposalStatus={row?.proposalStatus ?? "idle"}
    source={row?.source ?? "oauth"}
    activitySwept={Boolean(row?.activitySweptAt)}
  />

  <StepActions showPrimary={false} skippable skipLabel={m.common_actions_back()} onSkip={onBack} />
{:else if view === "proposalFailed"}
  <div class={NOTICE_CLASS} role="alert">
    <p class="text-pretty text-[13px] leading-5">
      {exhausted ? PROPOSAL_EXHAUSTED_LINE : PROPOSAL_FAILED_LINE}
    </p>
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
      {exhausted ? PROPOSAL_EXHAUSTED_HINT : PROPOSAL_FAILED_HINT}
    </p>
  </div>

  <StepActions
    primaryLabel={exhausted ? START_OVER_CTA : m.common_actions_try_again()}
    onPrimary={exhausted ? restart : retry}
    primaryLoading={actions.isPending(exhausted ? "restart" : "retryProposal")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else}
  <p class={`${NOTICE_CLASS} text-pretty text-[13px] leading-5 text-muted-foreground`}>
    {copy?.circlesEmpty}
  </p>

  <StepActions
    primaryLabel={reviewing ? m.common_actions_continue() : createCirclesLabel(0)}
    onPrimary={reviewing ? onContinue : confirm}
    primaryLoading={actions.isPending("confirmCircles")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{/if}
