<script lang="ts">
  import type {
    StreamedPullRequestOutput,
    StreamedPullRequestStatusOutput,
  } from "./codingActivity";
  import ArrowUpRightIcon from "@lucide/svelte/icons/arrow-up-right";
  import GitPullRequestIcon from "@lucide/svelte/icons/git-pull-request";
  import { m } from "@reintersect/copy/messages";
  import CodingAuthorAvatar from "./CodingAuthorAvatar.svelte";
  import { describePullRequestChecks, describePullRequestReviews } from "./codingActivity";

  interface Props {
    pullRequest?: StreamedPullRequestOutput;
    status?: StreamedPullRequestStatusOutput;
    onLinkClick?: () => void;
  }

  const { pullRequest, status, onLinkClick }: Props = $props();

  const PULL_REQUEST_STATES: Record<"open" | "closed" | "merged", string> = {
    open: m.common_labels_state_open(),
    closed: m.common_labels_state_closed(),
    merged: m.common_labels_state_merged(),
  };
  const CHECK_CONCLUSIONS: Record<string, string> = {
    action_required: m.agents_activity_pull_request_check_action_required(),
    cancelled: m.agents_activity_pull_request_check_cancelled(),
    failure: m.common_status_failed(),
    neutral: m.agents_activity_pull_request_check_neutral(),
    skipped: m.common_status_skipped(),
    stale: m.agents_activity_pull_request_check_stale(),
    startup_failure: m.agents_activity_pull_request_check_startup_failure(),
    success: m.agents_activity_pull_request_check_success(),
    timed_out: m.common_status_timed_out(),
  };

  const conclusionLabel = (conclusion: string) => {
    const spaced = conclusion.replaceAll("_", " ").toLowerCase();

    return CHECK_CONCLUSIONS[conclusion] ?? `${spaced.slice(0, 1).toUpperCase()}${spaced.slice(1)}`;
  };

  const details = $derived<StreamedPullRequestOutput | StreamedPullRequestStatusOutput | undefined>(
    pullRequest ?? status,
  );
  const author = $derived(
    details?.author?.name ? { ...details.author, name: details.author.name } : undefined,
  );
  const failingChecks = $derived(
    (status?.checks?.failing ?? []).flatMap((check) =>
      check?.name === undefined || check.conclusion === undefined
        ? []
        : [{ ...check, name: check.name, conclusion: check.conclusion }],
    ),
  );
  const stateLabel = $derived.by(() => {
    if (pullRequest) {
      if (pullRequest.draft === true) return m.agents_activity_pull_request_state_draft();
      if (pullRequest.state) return PULL_REQUEST_STATES[pullRequest.state];

      return;
    }
    if (!status) return;

    if (status.draft) return m.agents_activity_pull_request_state_draft();

    return status.state ? PULL_REQUEST_STATES[status.state] : undefined;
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
          class="text-muted-foreground shrink-0 rounded-full border px-1.5 text-[11px] leading-4"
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
        {#if status.localHeadPublished === false}
          <span class="text-amber-800 dark:text-amber-400">
            {m.agents_activity_pull_request_local_commits_unpublished()}
          </span>
        {/if}
      </span>

      {#each failingChecks as check, index (index)}
        <span
          class="mt-1 block break-all font-mono text-[11px] text-red-700 dark:text-red-400"
          title={`${check.name}: ${conclusionLabel(check.conclusion)}`}
        >
          {check.name}: {conclusionLabel(check.conclusion)}
        </span>
      {/each}
    {/if}
  </a>
{/if}
