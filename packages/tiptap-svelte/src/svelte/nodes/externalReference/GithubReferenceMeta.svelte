<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Clock from "@lucide/svelte/icons/clock";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import GitCommitHorizontal from "@lucide/svelte/icons/git-commit-horizontal";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import {
    githubDuration,
    githubElapsedDuration,
    githubReferenceState,
  } from "./GithubPresentation";
  import GithubReferenceAuthor from "./GithubReferenceAuthor.svelte";
  import GithubStatusIcon from "./GithubStatusIcon.svelte";
  import { GITHUB_CARD_LINK_CLASS } from "./visual";

  interface Props {
    details: GithubReferenceDetails;
    now?: number;
  }

  const { details, now = Date.now() }: Props = $props();

  const completedChecksRunUrl = $derived(
    details.kind === "pull_request" && details.checks?.failing === 0 && details.checks.running === 0
      ? details.checks.runUrl
      : null,
  );

  const pushed = useTimestamp(() => ({
    time: new Date(details.kind === "repository" ? (details.pushedAt ?? 0) : 0),
    live: false,
  }));
  const LANGUAGE_COLORS = new Map([
    ["TypeScript", "#3178c6"],
    ["JavaScript", "#f1e05a"],
    ["Python", "#3572A5"],
    ["Rust", "#dea584"],
    ["Go", "#00ADD8"],
    ["Svelte", "#ff3e00"],
  ]);
  const durationMs = $derived(
    details.kind === "run" || details.kind === "job" ? githubElapsedDuration(details, now) : null,
  );
  const actionTiming = $derived.by(() => {
    if (details.kind !== "run" && details.kind !== "job") return "";

    const duration = githubDuration(durationMs);
    if (details.kind !== "run" || !details.event) return duration ?? "";

    const event =
      details.event === "workflow_dispatch"
        ? m.editor_references_github_run_event_manual()
        : m.editor_references_github_run_event({ event: details.event.replaceAll("_", " ") });
    return [duration, event].filter(Boolean).join(" ");
  });
  const reviewDecision = $derived(
    details.kind === "pull_request" && details.state === "open" && details.reviewDecision
      ? details.reviewDecision.replaceAll("_", " ")
      : null,
  );
  const ITEM_CLASS = "inline-flex min-w-0 max-w-full items-center gap-1.5";
</script>

{#if details.kind === "repository"}
  {#if details.language}
    <span class={ITEM_CLASS}
      ><span
        class="size-2 shrink-0 rounded-full"
        style:background-color={LANGUAGE_COLORS.get(details.language) ?? "currentColor"}
      ></span>{details.language}</span
    >
  {/if}
  {#if details.defaultBranch}
    <span class={ITEM_CLASS}
      ><GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="max-w-[15ch] truncate" title={details.defaultBranch}
        >{details.defaultBranch}</span
      ></span
    >
  {/if}
  {#if details.openPrCount !== null}
    <span class={ITEM_CLASS}
      ><GitPullRequest class="size-3.5 shrink-0" aria-hidden="true" />
      {m.editor_references_github_open_pr_count({
        count: details.openPrCount,
      })}</span
    >
  {/if}
  {#if details.pushedAt}
    <span class={ITEM_CLASS}
      ><GitCommitHorizontal class="size-3.5 shrink-0" aria-hidden="true" />{pushed.time}</span
    >
  {/if}
  {#if details.archived}
    <span>{m.editor_references_github_archived()}</span>
  {/if}
{:else}
  <span class="{ITEM_CLASS} capitalize"
    ><GithubStatusIcon kind={details.kind} {details} />{githubReferenceState(details)}</span
  >
  {#if details.kind === "pull_request"}
    {#if reviewDecision}
      <span class="shrink-0 whitespace-nowrap">{reviewDecision}</span>
    {/if}
    <GithubReferenceAuthor login={details.author} avatarUrl={details.authorAvatarUrl} />
    {#if details.baseBranch}
      <span class={ITEM_CLASS}
        ><GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="max-w-[15ch] truncate" title={details.baseBranch}
          >{m.editor_references_github_into_branch({ branch: details.baseBranch })}</span
        ></span
      >
    {/if}
    {#if details.checks && details.checks.total > 0}
      <a
        href={completedChecksRunUrl ?? `https://github.com/${encodeURIComponent(details.owner)}/${encodeURIComponent(details.repo)}/pull/${details.number}/checks`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={completedChecksRunUrl
          ? m.editor_references_github_checks_run_label({
              count: details.checks.total,
              failing: details.checks.failing,
              running: details.checks.running,
            })
          : m.editor_references_github_checks_pull_request_label({
              count: details.checks.total,
              failing: details.checks.failing,
              running: details.checks.running,
            })}
        class="{ITEM_CLASS} {GITHUB_CARD_LINK_CLASS}"
      >
        {#if details.checks.failing > 0}
          <CircleX class="size-3.5 text-red-700 dark:text-[#f85149]" aria-hidden="true" />
          {m.editor_references_github_checks_failing({ count: details.checks.failing })}
        {:else if details.checks.running > 0}
          <LoaderCircle
            class="size-3.5 text-yellow-700 motion-safe:animate-spin dark:text-[#d29922]"
            aria-hidden="true"
          /><span
            >{m.editor_references_github_checks_pending({ count: details.checks.running })}</span
          >
        {:else}
          <CircleCheck class="size-3.5 text-green-700 dark:text-[#3fb950]" aria-hidden="true" />
          {m.editor_references_github_checks_total({ count: details.checks.total })}
        {/if}
      </a>
    {/if}
    <span class="inline-flex gap-1 tabular-nums"
      ><span class="text-green-700 dark:text-[#3fb950]">+{details.additions}</span
      ><span class="text-red-700 dark:text-[#f85149]">−{details.deletions}</span></span
    >
  {:else if details.kind === "run" || details.kind === "job"}
    {#if durationMs !== null || (details.kind === "run" && details.event)}
      <span class="inline-flex min-w-0 items-center gap-1 tabular-nums" aria-live="off">
        {#if durationMs !== null}
          <Clock class="size-3.5 shrink-0" aria-hidden="true" />
        {/if}
        <span>{actionTiming}</span>
      </span>
    {/if}
  {/if}
{/if}
