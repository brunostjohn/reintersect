<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { githubActionState, githubDuration, githubElapsedDuration } from "./GithubPresentation";
  import GithubStatusIcon from "./GithubStatusIcon.svelte";
  import { centreRunningRow } from "./githubRunningRow";

  interface Props {
    details: Extract<GithubReferenceDetails, { kind: "run" }>;
    now?: number;
  }

  const { details, now = Date.now() }: Props = $props();

  const jobs = $derived(details.jobs);
  const overflow = $derived(Math.max(0, (details.totalJobs ?? jobs.length) - jobs.length));

  let list = $state<HTMLElement | null>(null);

  $effect(() => {
    void jobs;
    if (list) centreRunningRow(list);
  });
</script>

<div
  class="relative max-h-48 overflow-y-auto overscroll-contain rounded-lg border border-[color:var(--thread-edge,hsl(var(--border)/0.7))]"
  bind:this={list}
>
  <ul
    class="flex list-none flex-col divide-y divide-[color:var(--thread-rule,hsl(var(--border)/0.6))] p-0 text-[13px] text-muted-foreground"
    aria-label={m.editor_references_github_jobs_label()}
  >
    {#each jobs as job (job.jobId)}
      {@const state = githubActionState(job.status, job.conclusion)}
      <li data-running={job.status === "in_progress" ? "" : undefined}>
        <a
          href={`https://github.com/${encodeURIComponent(details.owner)}/${encodeURIComponent(details.repo)}/actions/runs/${details.runId}/job/${job.jobId}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={m.editor_references_github_job_link_label({
            name: job.name,
            state,
            duration: githubDuration(job.durationMs)
              ? m.editor_references_github_job_duration_suffix({
                  duration: githubDuration(job.durationMs) ?? "",
                })
              : "",
            failedStep: job.failedStep
              ? m.editor_references_github_job_failed_step_suffix({ step: job.failedStep })
              : "",
          })}
          class="block px-3 py-2 [@media(pointer:coarse)]:min-h-11 transition-colors hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-white/5"
        >
          <div class="flex min-w-0 items-center gap-2">
            <GithubStatusIcon kind="job" status={job.status} conclusion={job.conclusion} />
            <span
              class="min-w-0 flex-1 line-clamp-2 break-words"
              class:font-medium={state === "Failed" || state === "Running"}
              class:text-foreground={state === "Failed" || state === "Running"}
              title={job.name}
              >{job.name}</span
            >
            <span class="shrink-0 text-xs tabular-nums" aria-live="off"
              >{state === "Skipped" ? state : (githubDuration(githubElapsedDuration(job, now)) ?? state)}</span
            >
          </div>
          {#if job.failedStep}
            <p class="mt-0.5 break-words pl-[22px] text-xs">
              {m.editor_references_github_job_failed_at()}
              <span class="font-mono text-foreground/85 [overflow-wrap:anywhere]"
                >{job.failedStep}</span
              >
            </p>
          {/if}
        </a>
      </li>
    {/each}
  </ul>
  {#if details.jobsUnavailable}
    <p class="p-3 text-xs text-muted-foreground">
      {m.editor_references_github_jobs_unavailable()}
    </p>
  {:else if jobs.length === 0}
    <p class="p-3 text-xs text-muted-foreground">
      {details.status === "completed"
        ? m.editor_references_github_jobs_empty_completed()
        : m.editor_references_github_jobs_empty()}
    </p>
  {/if}
  {#if overflow > 0}
    <a
      href={details.url}
      target="_blank"
      rel="noopener noreferrer"
      class="block border-t border-[color:var(--thread-rule,hsl(var(--border)/0.6))] px-3 py-2 [@media(pointer:coarse)]:min-h-11 text-xs text-muted-foreground underline underline-offset-2"
      >{m.editor_references_github_jobs_overflow({ count: overflow })}</a
    >
  {/if}
</div>
