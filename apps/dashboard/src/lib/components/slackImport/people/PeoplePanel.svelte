<script lang="ts">
  import type { SlackReviewableStepPanelProps } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Shimmer } from "@reintersect/ui";
  import { watch } from "runed";
  import { onMount } from "svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { invitePeopleLabel, LOAD_FAILED_LINE } from "$lib/components/slackImport/copy";
  import PeopleReview from "./PeopleReview.svelte";
  import PeopleToolbar from "./PeopleToolbar.svelte";
  import PersonRow from "./PersonRow.svelte";
  import { PeopleDraft } from "./peopleDraft.svelte";

  interface Props extends SlackReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const draft = new PeopleDraft(() => importState.people);

  const importId = $derived(importState.current?.id);
  const personCount = $derived(importState.current?.personCount ?? 0);
  const loading = $derived(importState.peopleLoading);
  const ready = $derived(!(importState.error || loading));
  const empty = $derived(!loading && draft.alreadyHereCount === draft.entries.length);
  const emptyTitle = $derived(
    draft.alreadyHereCount > 1
      ? m.slack_import_people_everyone_here()
      : m.slack_import_people_just_you(),
  );
  const loadingLine = $derived(
    personCount > 0
      ? m.slack_import_people_loading_count({ count: personCount })
      : m.slack_import_people_loading(),
  );
  const summary = $derived.by(() => {
    const inviting = m.slack_import_people_summary_inviting({ count: draft.inviteCount });
    const here = draft.alreadyHereCount;
    if (here === 0) return inviting;

    return `${inviting} ${m.slack_import_people_summary_here({ count: here })}`;
  });

  onMount(() => importState.wantPeople());

  watch(() => $state.snapshot(importState.people), draft.seed);

  const invite = () => {
    if (!importId) return;

    actions.invitePeople(importId, { personIds: draft.personIds });
  };
</script>

{#if importState.error}
  <p class="text-[13px] text-muted-foreground" role="alert">{LOAD_FAILED_LINE}</p>
{:else if loading}
  <div class="rounded-xl border border-border/70 px-4 py-4 sm:px-5" role="status">
    <Shimmer as="span" class="text-[13px] text-muted-foreground">
      {loadingLine}
    </Shimmer>
  </div>
{:else if reviewing}
  <PeopleReview people={importState.people} />
{:else if empty}
  <div class="flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 sm:px-5">
    <p class="text-sm font-medium">{emptyTitle}</p>
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
      {m.slack_import_people_empty_body()}
    </p>
  </div>
{:else}
  <div class="overflow-hidden rounded-xl border border-border/70">
    <PeopleToolbar {draft} />

    {#if draft.visible.length > 0}
      <ul
        class="max-h-[min(60vh,30rem)] divide-y divide-border/50 overflow-y-auto overscroll-contain"
        aria-label={m.slack_import_people_list_label()}
      >
        {#each draft.visible as entry (entry.person.id)}
          <PersonRow {entry} {draft} />
        {/each}
      </ul>
    {:else}
      <p class="px-4 py-6 text-center text-[13px] text-muted-foreground">
        {m.slack_import_people_no_matches()}
      </p>
    {/if}
  </div>

  <p class="mt-3 text-[13px] text-muted-foreground tabular-nums" aria-live="polite">{summary}</p>
{/if}

{#if ready && reviewing}
  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if ready}
  <StepActions
    primaryLabel={invitePeopleLabel(draft.inviteCount)}
    onPrimary={invite}
    primaryDisabled={!importId}
    primaryLoading={actions.isPending("invitePeople")}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{/if}
