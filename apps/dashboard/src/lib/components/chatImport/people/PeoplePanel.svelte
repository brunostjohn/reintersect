<script lang="ts">
  import type { ChatImportReviewableStepPanelProps } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Shimmer } from "@reintersect/ui";
  import { watch } from "runed";
  import { onMount } from "svelte";
  import { LOAD_FAILED_LINE } from "$lib/components/chatImport/copy";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import PeopleEditor from "./PeopleEditor.svelte";
  import PeopleReview from "./PeopleReview.svelte";
  import { invitePeopleLabel } from "./peopleCopy";
  import { PeopleDraft } from "./peopleDraft.svelte";

  interface Props extends ChatImportReviewableStepPanelProps {}

  const { importState, actions, reviewing, onBack, onContinue }: Props = $props();

  const draft = new PeopleDraft(() => importState.people);

  const importId = $derived(importState.current?.id);
  const personCount = $derived(importState.current?.personCount ?? 0);
  const loading = $derived(importState.peopleLoading);
  const ready = $derived(!(importState.error || loading));
  const empty = $derived(!loading && draft.alreadyHereCount === draft.entries.length);
  const emptyTitle = $derived(
    draft.alreadyHereCount > 1
      ? m.chat_import_people_everyone_here()
      : m.chat_import_people_just_you(),
  );
  const loadingLine = $derived(
    personCount > 0
      ? m.chat_import_people_loading_count({ count: personCount })
      : m.chat_import_people_loading(),
  );
  const summary = $derived.by(() => {
    const inviting = m.chat_import_people_summary_inviting({ count: draft.inviteCount });
    const here = draft.hereCount;
    if (here === 0) return inviting;

    return `${inviting} ${m.chat_import_people_summary_here({ count: here })}`;
  });

  onMount(() => importState.wantPeople());

  watch(() => $state.snapshot(importState.people), draft.seed);

  const invite = () => {
    if (!importId) return;

    actions.invitePeople(importId, {
      personIds: draft.personIds,
      memberMatches: draft.matches.pairs,
      dismissedSuggestionPersonIds: draft.matches.dismissedSuggestionPersonIds,
    });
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
      {m.chat_import_people_empty_body()}
    </p>
  </div>
{:else}
  <PeopleEditor {draft} />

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
