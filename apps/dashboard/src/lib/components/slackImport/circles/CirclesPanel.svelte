<script lang="ts">
  import type { SlackReviewableStepPanelProps } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import SnapshotWorking from "$lib/components/slackImport/connect/SnapshotWorking.svelte";
  import {
    CIRCLES_CREATE_FAILED_HINT,
    CIRCLES_CREATING_LINE,
    createCirclesLabel,
    importFailureLine,
    PROPOSAL_EXHAUSTED_HINT,
    PROPOSAL_EXHAUSTED_LINE,
    PROPOSAL_FAILED_HINT,
    PROPOSAL_FAILED_LINE,
    RECONNECT_SCOPE_CTA,
    RECONNECT_SCOPE_HINT,
    RECONNECT_SCOPE_LINE,
    RETRY_RECONNECT_LINE,
    START_OVER_CTA,
  } from "$lib/components/slackImport/copy";
  import StatusLine from "$lib/components/slackImport/StatusLine.svelte";
  import CirclesWorkbench from "./CirclesWorkbench.svelte";
  import { CirclesDraft } from "./circlesDraft.svelte";
  import { circlesStepView, showsWorkbench } from "./circlesStepView";
  import { createBlockers } from "./createBlockers";
  import WorkbenchFooter from "./WorkbenchFooter.svelte";
  import { dismissUndoToast } from "./workbenchActions";

  interface Props extends SlackReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const NOTICE_CLASS = "flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 sm:px-5";

  const draft = new CirclesDraft(() => ({
    groups: importState.groups,
    channels: importState.channels,
    windowDays: importState.current?.windowDays ?? 0,
  }));

  const row = $derived(importState.current);
  const view = $derived(circlesStepView({ row, reviewing, channels: importState.channels.length }));
  const exhausted = $derived(
    Option.exists(actions.proposalRetriesExhausted, (importId) => importId === row?.id),
  );
  const needsReconnect = $derived(
    Option.exists(actions.retryNeedsReconnect, (importId) => importId === row?.id),
  );
  const returnTo = $derived(
    page.url.searchParams.get("from") === "settings"
      ? `${resolve("/onboarding/slack")}?from=settings`
      : resolve("/onboarding/slack"),
  );
  const blockers = $derived(createBlockers(draft.overview));

  const confirm = () => {
    if (!row) return;

    dismissUndoToast();
    actions.confirmCircles(row.id, draft.overview.confirmation);
  };

  const retry = () => {
    if (!row) return;

    actions.retryProposal(row.id);
  };

  const retryCreation = () => {
    if (!row) return;

    actions.retry(row.id);
  };

  const restart = () => {
    if (!row) return;

    actions.restart(row.id, { method: row.source, returnTo });
  };
</script>

{#if showsWorkbench(view)}
  <CirclesWorkbench {draft} editable={view === "reviewing"} windowDays={row?.windowDays ?? 0} />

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
{:else if view === "creationFailed"}
  <div class={NOTICE_CLASS} role="alert">
    <p class="text-pretty text-[13px] leading-5">
      {importFailureLine({ stage: "circles", code: row?.failureCode ?? null })}
    </p>
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
      {needsReconnect ? RETRY_RECONNECT_LINE : CIRCLES_CREATE_FAILED_HINT}
    </p>
  </div>

  <StepActions
    primaryLabel={needsReconnect ? START_OVER_CTA : m.common_actions_try_again()}
    onPrimary={needsReconnect ? restart : retryCreation}
    primaryLoading={actions.isPending(needsReconnect ? "restart" : "retry")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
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
    teamName={row?.slackTeamName ?? null}
    teamIconUrl={row?.slackTeamIconUrl ?? null}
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
    {m.slack_import_circles_empty()}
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
