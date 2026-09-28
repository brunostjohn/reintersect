<script lang="ts">
  import type { PublishedDecisionRecord } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { FacehashAvatar, useTimestamp } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { IdentityName } from "$lib/components/identity";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    decision: PublishedDecisionRecord;
  }

  const { decision }: Props = $props();

  const noteId = $props.id();
  let noteOpen = $state(false);

  const participants = $derived(decision.participants);
  const replyCount = $derived(decision.sourceRun?.commentCountAtResolve);
  const resolutionNote = $derived(decision.sourceRun?.resolutionNote);
  const visibleParticipants = $derived(participants.slice(0, 3));
  const wideOverflowCount = $derived(Math.max(0, participants.length - 3));
  const narrowOverflowCount = $derived(Math.max(0, participants.length - 2));
  const resolverName = $derived(
    decision.resolvedById === null
      ? m.circles_former_member()
      : userDisplayName(decision.resolvedBy?.user, "") || undefined,
  );
  const decisionDate = $derived(new Date(decision.createdAt));
  const decisionTimestamp = useTimestamp(() => ({ time: decisionDate }));
  const participantName = (participant: PublishedDecisionRecord["participants"][number]) =>
    userDisplayName(participant.member?.user, "");
  const replyLabel = $derived.by(() => {
    if (replyCount === undefined) return null;
    return m.common_counts_replies({ count: replyCount });
  });
  const participantLabel = $derived(
    m.circles_decision_footer_contributors({ count: participants.length }),
  );
</script>

<div class="mt-4 border-t border-border/70">
  <div class="flex min-w-0 items-center gap-2.5 py-3">
    {#if participants.length > 0}
      <div class="flex shrink-0 items-center">
        {#each visibleParticipants as participant, index (participant.id)}
          <div
            class:decision-participant-third={index === 2}
            class="relative size-5 shrink-0 {index === 0 ? '' : '-ml-1.5'}"
          >
            <FacehashAvatar
              id={participant.memberId}
              name={participantName(participant)}
              loading={!participant.member?.user}
              imageUrl={wrapApollo(participant.member?.user?.image)}
              srcset={buildAvatarSrcset({
                image: participant.member?.user?.image,
                imageTransformedAt: participant.member?.user?.imageTransformedAt,
              })}
              sizes="20px"
              class="size-5 ring-2 ring-card"
            />
          </div>
        {/each}
        {#if wideOverflowCount > 0}
          <div
            class="decision-participant-wide-overflow -ml-1.5 flex size-5 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground ring-2 ring-card"
          >
            +{wideOverflowCount}
          </div>
        {/if}
        {#if narrowOverflowCount > 0}
          <div
            class="decision-participant-narrow-overflow -ml-1.5 hidden size-5 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground ring-2 ring-card"
          >
            +{narrowOverflowCount}
          </div>
        {/if}
      </div>
    {/if}
    <div class="min-w-0">
      {#if replyLabel}
        <p class="truncate text-[12.5px] leading-none text-muted-foreground">
          {m.circles_decision_footer_based_on()}
          <span class="text-foreground/90">{replyLabel}</span>
          {#if participants.length > 0}
            {m.circles_decision_footer_from()}
            <span class="text-foreground/90">{participantLabel}</span>
          {/if}
        </p>
      {/if}
      <p
        class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-[12.5px] leading-none text-muted-foreground"
        class:mt-1={replyLabel !== null}
      >
        <span class="truncate"
          >{m.circles_decision_footer_resolved_by()}
          <span class="text-foreground/90"><IdentityName name={resolverName} /></span></span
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
            aria-controls={noteId}
            onclick={() => (noteOpen = !noteOpen)}
          >
            {m.circles_decision_footer_with_note()}
          </button>
        {/if}
      </p>
    </div>
  </div>

  {#if resolutionNote}
    <div
      id={noteId}
      class="decision-resolution-note-grid"
      class:decision-resolution-note-grid-open={noteOpen}
      aria-hidden={!noteOpen}
      inert={!noteOpen}
    >
      <div class="min-h-0 overflow-hidden">
        <div
          class="decision-resolution-note-inner pt-1 pb-3 text-[13px] leading-[1.55] text-muted-foreground"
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
