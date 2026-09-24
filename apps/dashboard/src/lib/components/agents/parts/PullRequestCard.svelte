<script lang="ts">
  import type { PullRequestOutput, PullRequestStatusOutput } from "./codingActivity";
  import ArrowUpRightIcon from "@lucide/svelte/icons/arrow-up-right";
  import GitPullRequestIcon from "@lucide/svelte/icons/git-pull-request";
  import CodingAuthorAvatar from "./CodingAuthorAvatar.svelte";
  import { describePullRequestChecks, describePullRequestReviews } from "./codingActivity";

  interface Props {
    pullRequest?: PullRequestOutput;
    status?: PullRequestStatusOutput;
    onLinkClick?: () => void;
  }

  const { pullRequest, status, onLinkClick }: Props = $props();

  const PULL_REQUEST_STATES: Record<PullRequestStatusOutput["state"], string> = {
    open: "Open",
    closed: "Closed",
    merged: "Merged",
  };
  const CHECK_CONCLUSIONS: Record<string, string> = {
    action_required: "Needs action",
    cancelled: "Cancelled",
    failure: "Failed",
    neutral: "Neutral",
    skipped: "Skipped",
    stale: "Stale",
    startup_failure: "Failed to start",
    success: "Passed",
    timed_out: "Timed out",
  };

  const conclusionLabel = (conclusion: string) => {
    const spaced = conclusion.replaceAll("_", " ").toLowerCase();

    return CHECK_CONCLUSIONS[conclusion] ?? `${spaced.slice(0, 1).toUpperCase()}${spaced.slice(1)}`;
  };

  const details = $derived<PullRequestOutput | PullRequestStatusOutput | undefined>(
    pullRequest ?? status,
  );
  const author = $derived(details?.author?.name ? details.author : undefined);
  const stateLabel = $derived.by(() => {
    if (pullRequest) {
      return pullRequest.draft ? "Draft" : PULL_REQUEST_STATES[pullRequest.state ?? "open"];
    }
    if (!status) return;

    return status.draft ? "Draft" : PULL_REQUEST_STATES[status.state];
  });
</script>

{#if details}
  <a
    href={details.url}
    target="_blank"
    rel="noopener noreferrer"
    data-pull-request-status={status ? "" : undefined}
    onclick={onLinkClick}
    class="group/pull-request bg-muted/30 hover:bg-muted/60 block rounded-md border px-3 py-2 text-xs transition-colors"
  >
    <div class="flex items-center gap-2">
      {#if author}
        <CodingAuthorAvatar name={author.name} imageUrl={author.avatarUrl} />
      {/if}

      <span
        class="text-foreground min-w-0 flex-1 truncate text-[13px] font-medium"
        title={details.title}
      >
        {details.title}
      </span>
      {#if stateLabel}
        <span
          class="text-muted-foreground shrink-0 rounded-full border px-1.5 text-[10px] leading-4"
        >
          {stateLabel}
        </span>
      {/if}
      <ArrowUpRightIcon
        class="text-muted-foreground group-hover/pull-request:text-foreground size-3.5 shrink-0 transition-colors"
      />
    </div>

    <span class="text-muted-foreground mt-1 flex items-center gap-1.5 text-[11px] [&_svg]:shrink-0">
      <GitPullRequestIcon class="size-3" />
      <span class="font-mono">{details.repository} #{details.number}</span>
      <span aria-hidden="true">·</span>
      <span class="min-w-0 truncate font-mono" title={details.branch}>{details.branch}</span>
    </span>

    {#if status}
      <span class="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
        <span>{describePullRequestChecks(status)} {describePullRequestReviews(status)}</span>
        {#if !status.localHeadPublished}
          <span class="text-amber-600 dark:text-amber-400">Local commits not published</span>
        {/if}
      </span>

      {#each status.checks.failing as check (check.name)}
        <span
          class="mt-1 block break-all font-mono text-[11px] text-red-600 dark:text-red-400"
          title={`${check.name}: ${conclusionLabel(check.conclusion)}`}
        >
          {check.name}: {conclusionLabel(check.conclusion)}
        </span>
      {/each}
    {/if}
  </a>
{/if}
