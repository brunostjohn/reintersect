<script lang="ts">
  import type { DecisionPost, PublishedDecisionRecord } from "./types";
  import { Button, useTimestamp } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    post: DecisionPost;
    decision: PublishedDecisionRecord;
    isPending: boolean;
    isFailed: boolean;
    decisionsEnabled: boolean;
    onRetry: () => void;
  }

  const { post, decision, isPending, isFailed, decisionsEnabled, onRetry }: Props = $props();

  const participants = $derived(decision.participants);
  const visibleParticipants = $derived(participants.slice(0, 3));
  const wideOverflowCount = $derived(Math.max(0, participants.length - 3));
  const narrowOverflowCount = $derived(Math.max(0, participants.length - 2));
  const latestRun = $derived(post.latestDecisionRun);
  const resolverName = $derived(
    [decision.resolvedBy?.user?.firstName, decision.resolvedBy?.user?.lastName]
      .filter(Boolean)
      .join(" ") || "a former member",
  );
  const decisionDate = $derived(new Date(decision.createdAt));
  const decisionTimestamp = useTimestamp(() => ({ time: decisionDate }));
  const latestRunDate = $derived(new Date(latestRun?.createdAt ?? 0));
  const latestRunTimestamp = useTimestamp(() => ({ time: latestRunDate }));
  const replyLabel = $derived(
    `${post.commentCount} ${post.commentCount === 1 ? "reply" : "replies"}`,
  );
  const participantLabel = $derived(
    `${participants.length} ${participants.length === 1 ? "contributor" : "contributors"}`,
  );
</script>

<div class="mt-6 flex min-w-0 items-center gap-3 border-t border-border/70 py-3.5">
  {#if participants.length > 0}
    <div class="flex shrink-0 items-center">
      {#each visibleParticipants as participant, index (participant.id)}
        <div
          class:decision-participant-third={index === 2}
          class="relative size-[22px] shrink-0 {index === 0 ? '' : '-ml-[7px]'}"
        >
          <AvatarWrapper
            memberId={participant.memberId}
            user={participant.member?.user ?? null}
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
    <p class="truncate text-[12.5px] leading-none text-muted-foreground">
      Based on <span class="text-foreground/90">{replyLabel}</span>
      {#if participants.length > 0}
        from <span class="text-foreground/90">{participantLabel}</span>
      {/if}
    </p>
    <p
      class="mt-1 flex min-w-0 items-center gap-1 whitespace-nowrap text-xs leading-none text-muted-foreground"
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
    </p>
    {#if isPending && latestRun}
      <p
        {...testIdProps("decisionPending")}
        class="mt-1.5 text-xs leading-[1.45] text-muted-foreground"
      >
        <span class="decision-shimmer" data-text="Regenerating">Regenerating</span>, started
        <time datetime={latestRunDate.toISOString()} title={latestRunDate.toLocaleString()}
          >{latestRunTimestamp.time}</time
        >. Replies posted since then are not included yet.
      </p>
    {:else if isFailed && latestRun}
      <p
        {...testIdProps("decisionFailed")}
        class="mt-1.5 text-xs leading-[1.45] text-muted-foreground"
      >
        {latestRun.failureReason ??
            "We couldn't make a clear decision from the replies since this was resolved."}
      </p>
    {/if}
  </div>
  {#if decisionsEnabled && isFailed && latestRun}
    <Button
      variant="link"
      size="sm"
      class="ml-auto h-auto shrink-0 self-end p-0 text-xs text-foreground underline underline-offset-4"
      onclick={onRetry}
    >
      Try again
    </Button>
  {/if}
</div>

<style>
  @container (max-width: 419px) {
    .decision-participant-third,
    .decision-participant-wide-overflow {
      display: none;
    }

    .decision-participant-narrow-overflow {
      display: flex;
    }
  }

  .decision-shimmer {
    position: relative;
    display: inline-block;
    color: var(--shimmer-base, hsl(var(--muted-foreground)));
  }

  .decision-shimmer::before {
    position: absolute;
    inset: 0;
    color: transparent;
    pointer-events: none;
    content: attr(data-text);
    background-image: linear-gradient(
      90deg,
      transparent 0%,
      transparent 40%,
      var(--shimmer-highlight, hsl(var(--foreground))) 50%,
      transparent 60%,
      transparent 100%
    );
    background-repeat: no-repeat;
    background-size: var(--shimmer-band, 400%) 100%;
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: decision-shimmer var(--shimmer-dur, 2000ms) var(--shimmer-ease, linear) infinite;
  }

  @keyframes decision-shimmer {
    0% {
      background-position: 100% 0;
    }

    100% {
      background-position: 0% 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .decision-shimmer::before {
      animation: none;
    }
  }
</style>
