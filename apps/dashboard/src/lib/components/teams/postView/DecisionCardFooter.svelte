<script lang="ts">
  import type { PublishedDecisionRecord } from "./types";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { FacehashAvatar, useTimestamp } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    decision: PublishedDecisionRecord;
  }

  const { decision }: Props = $props();

  let noteOpen = $state(false);

  const participants = $derived(decision.participants);
  const replyCount = $derived(decision.sourceRun?.commentCountAtResolve);
  const resolutionNote = $derived(decision.sourceRun?.resolutionNote);
  const visibleParticipants = $derived(participants.slice(0, 3));
  const wideOverflowCount = $derived(Math.max(0, participants.length - 3));
  const narrowOverflowCount = $derived(Math.max(0, participants.length - 2));
  const resolverName = $derived(userDisplayName(decision.resolvedBy?.user, "a former member"));
  const decisionDate = $derived(new Date(decision.createdAt));
  const decisionTimestamp = useTimestamp(() => ({ time: decisionDate }));
  const participantName = (participant: PublishedDecisionRecord["participants"][number]) =>
    userDisplayName(participant.member?.user);
  const replyLabel = $derived.by(() => {
    if (replyCount === undefined) return null;
    const noun = replyCount === 1 ? "reply" : "replies";
    return `${replyCount} ${noun}`;
  });
  const participantLabel = $derived(
    `${participants.length} ${participants.length === 1 ? "contributor" : "contributors"}`,
  );
</script>

<div class="mt-6 border-t border-border/70">
  <div class="flex min-w-0 items-center gap-3 py-3.5">
    {#if participants.length > 0}
      <div class="flex shrink-0 items-center">
        {#each visibleParticipants as participant, index (participant.id)}
          <div
            class:decision-participant-third={index === 2}
            class="relative size-[22px] shrink-0 {index === 0 ? '' : '-ml-[7px]'}"
          >
            <FacehashAvatar
              id={participant.memberId}
              name={participantName(participant)}
              imageUrl={wrapApollo(participant.member?.user?.image)}
              class="size-[22px] ring-2 ring-card"
            />
          </div>
        {/each}
        {#if wideOverflowCount > 0}
          <div
            class="decision-participant-wide-overflow -ml-[7px] flex size-[22px] items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-2 ring-card"
          >
            +{wideOverflowCount}
          </div>
        {/if}
        {#if narrowOverflowCount > 0}
          <div
            class="decision-participant-narrow-overflow -ml-[7px] hidden size-[22px] items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-2 ring-card"
          >
            +{narrowOverflowCount}
          </div>
        {/if}
      </div>
    {/if}
    <div class="min-w-0">
      {#if replyLabel}
        <p class="truncate text-[12.5px] leading-none text-muted-foreground">
          Based on <span class="text-foreground/90">{replyLabel}</span>
          {#if participants.length > 0}
            from <span class="text-foreground/90">{participantLabel}</span>
          {/if}
        </p>
      {/if}
      <p
        class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-xs leading-none text-muted-foreground"
        class:mt-1={replyLabel !== null}
      >
        <span class="truncate"
          >Resolved by <span class="text-foreground/90">{resolverName}</span></span
        >
        <time
          class="shrink-0"
          datetime={decisionDate.toISOString()}
          title={decisionDate.toLocaleString()}
          >{decisionTimestamp.time}</time
        >
        {#if resolutionNote}
          <button
            type="button"
            class="ml-0.5 inline-flex shrink-0 cursor-pointer items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={noteOpen}
            aria-controls={`decision-resolution-note-${decision.id}`}
            onclick={() => (noteOpen = !noteOpen)}
          >
            with note
          </button>
        {/if}
      </p>
    </div>
  </div>

  {#if resolutionNote}
    <div
      id={`decision-resolution-note-${decision.id}`}
      class="decision-resolution-note-grid"
      class:decision-resolution-note-grid-open={noteOpen}
      aria-hidden={!noteOpen}
      inert={!noteOpen}
    >
      <div class="min-h-0 overflow-hidden">
        <div
          class="decision-resolution-note-inner pb-4 pt-1 text-[13px] leading-[1.55] text-muted-foreground"
        >
          <MaybeStaticContent
            content={resolutionNote}
            memoKey={`${decision.sourceRunId}:resolution-note`}
            type="comments"
            config={READ_ONLY_RICH_TEXT_CONFIG}
          />
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .decision-resolution-note-grid {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 180ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .decision-resolution-note-grid-open {
    grid-template-rows: 1fr;
  }

  .decision-resolution-note-inner {
    opacity: 0;
    transform: translateY(-4px);
    transition:
      opacity 180ms cubic-bezier(0.4, 0, 0.2, 1),
      transform 180ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .decision-resolution-note-grid-open .decision-resolution-note-inner {
    opacity: 1;
    transform: translateY(0);
  }

  @container (max-width: 419px) {
    .decision-participant-third,
    .decision-participant-wide-overflow {
      display: none;
    }

    .decision-participant-narrow-overflow {
      display: flex;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .decision-resolution-note-grid,
    .decision-resolution-note-inner {
      transition: none;
    }
  }
</style>
