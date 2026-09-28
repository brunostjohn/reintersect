<script lang="ts">
  import type { SlackReviewableStepPanelProps } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import SnapshotWorking from "$lib/components/slackImport/connect/SnapshotWorking.svelte";
  import {
    createCirclesLabel,
    PROPOSAL_EXHAUSTED_HINT,
    PROPOSAL_EXHAUSTED_LINE,
    PROPOSAL_FAILED_HINT,
    PROPOSAL_FAILED_LINE,
    START_OVER_CTA,
  } from "$lib/components/slackImport/copy";
  import CircleReviewCard from "./CircleReviewCard.svelte";
  import { CirclesDraft } from "./circlesDraft.svelte";
  import FoldedChannels from "./FoldedChannels.svelte";
  import GeneralCircleCard from "./GeneralCircleCard.svelte";
  import ProposedCircleCard from "./ProposedCircleCard.svelte";
  import SkippedChannels from "./SkippedChannels.svelte";

  interface Props extends SlackReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const SETTLED_PROPOSAL = ["completed", "skipped", "failed"];

  const draft = new CirclesDraft(() => ({
    groups: importState.groups,
    channels: importState.channels,
  }));

  const row = $derived(importState.current);
  const proposalStatus = $derived(row?.proposalStatus ?? "idle");
  const working = $derived(!Array.contains(SETTLED_PROPOSAL, proposalStatus));
  const failed = $derived(proposalStatus === "failed");
  const exhausted = $derived(
    Option.exists(actions.proposalRetriesExhausted, (importId) => importId === row?.id),
  );
  const returnTo = $derived(
    page.url.searchParams.get("from") === "settings"
      ? `${resolve("/onboarding/slack")}?from=settings`
      : resolve("/onboarding/slack"),
  );
  const empty = $derived(importState.channels.length === 0);
  const general = $derived(Array.filter(draft.groups, (group) => group.isGeneral));
  const proposed = $derived(Array.filter(draft.groups, (group) => !group.isGeneral));

  const confirm = () => {
    if (!row) return;

    actions.confirmCircles(row.id, draft.confirmation);
  };

  const retry = () => {
    if (!row) return;

    actions.retryProposal(row.id);
  };

  const restart = () => {
    if (!row) return;

    actions.restart(row.id, { method: row.source, returnTo });
  };
</script>

{#if reviewing}
  <div class="flex flex-col gap-2.5">
    {#each draft.groups as group (group.key)}
      <CircleReviewCard {draft} {group} />
    {/each}

    <FoldedChannels {draft} editable={false} />
    <SkippedChannels {draft} editable={false} />
  </div>
{:else if working}
  <SnapshotWorking
    organizationId={row?.organizationId ?? null}
    teamName={row?.slackTeamName ?? null}
    teamIconUrl={row?.slackTeamIconUrl ?? null}
    channelCount={row?.channelCount ?? 0}
    personCount={row?.personCount ?? 0}
    {proposalStatus}
  />
{:else if failed}
  <div
    class="flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 sm:px-5"
    role="alert"
  >
    <p class="text-pretty text-[13px] leading-5">
      {exhausted ? PROPOSAL_EXHAUSTED_LINE : PROPOSAL_FAILED_LINE}
    </p>
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
      {exhausted ? PROPOSAL_EXHAUSTED_HINT : PROPOSAL_FAILED_HINT}
    </p>
  </div>
{:else if empty}
  <p
    class="rounded-xl border border-border/70 px-4 py-4 text-pretty text-[13px] leading-5 text-muted-foreground sm:px-5"
  >
    {m.slack_import_circles_empty()}
  </p>
{:else}
  <div class="flex flex-col gap-2.5">
    {#each general as group (group.key)}
      <GeneralCircleCard {draft} {group} />
    {/each}
    {#each proposed as group (group.key)}
      <ProposedCircleCard {draft} {group} />
    {/each}

    <FoldedChannels {draft} />
    <SkippedChannels {draft} />
  </div>
{/if}

{#if reviewing}
  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if working}
  <StepActions showPrimary={false} skippable skipLabel={m.common_actions_back()} onSkip={onBack} />
{:else if failed && exhausted}
  <StepActions
    primaryLabel={START_OVER_CTA}
    onPrimary={restart}
    primaryLoading={actions.isPending("restart")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if failed}
  <StepActions
    primaryLabel={m.common_actions_try_again()}
    onPrimary={retry}
    primaryLoading={actions.isPending("retryProposal")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else}
  <StepActions
    primaryLabel={createCirclesLabel(draft.included.length)}
    onPrimary={confirm}
    primaryDisabled={!draft.valid}
    primaryLoading={actions.isPending("confirmCircles")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{/if}
