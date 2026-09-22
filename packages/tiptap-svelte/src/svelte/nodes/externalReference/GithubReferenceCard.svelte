<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import GitCommitHorizontal from "@lucide/svelte/icons/git-commit-horizontal";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import Globe from "@lucide/svelte/icons/globe";
  import Lock from "@lucide/svelte/icons/lock";
  import { useTimestamp } from "@reintersect/ui";
  import { on } from "svelte/events";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import GithubActionJobs from "./GithubActionJobs.svelte";
  import GithubIcon from "./GithubIcon.svelte";
  import GithubJobSteps from "./GithubJobSteps.svelte";
  import { githubReferenceState } from "./GithubPresentation";
  import GithubReferenceMeta from "./GithubReferenceMeta.svelte";
  import { githubReadmeDocument } from "./githubReadme";
  import { linearDescriptionDocument } from "./linearDescription";
  import { GITHUB_CARD_LINK_CLASS } from "./visual";

  interface Props {
    details: GithubReferenceDetails;
  }

  const { details }: Props = $props();

  let now = $state(Date.now());
  const active = $derived(
    ((details.kind === "run" || details.kind === "job") && details.status === "in_progress") ||
      (details.kind === "run" && details.jobs.some((job) => job.status === "in_progress")),
  );

  $effect(() => {
    if (!active) return;

    const update = () => {
      if (!document.hidden) now = Date.now();
    };
    update();
    const timer = setInterval(update, 1000);
    const removeVisibilityListener = on(document, "visibilitychange", update);
    return () => {
      clearInterval(timer);
      removeVisibilityListener();
    };
  });

  const updatedAt = $derived.by(() => {
    if (details.kind === "job") return details.completedAt ?? details.startedAt;
    return "updatedAt" in details ? details.updatedAt : null;
  });
  const owner = $derived(details.owner.charAt(0).toUpperCase() + details.owner.slice(1));
  const repo = $derived(details.repo.charAt(0).toUpperCase() + details.repo.slice(1));
  const timestamp = useTimestamp(() => ({ time: new Date(updatedAt ?? 0), live: false }));
  const description = $derived(
    details.description ? linearDescriptionDocument(details.description) : null,
  );
  const readme = $derived(
    details.kind === "repository" && details.readmeExcerpt
      ? githubReadmeDocument(details.readmeExcerpt, details.repo)
      : null,
  );
  const headerLabel = $derived.by(() => {
    if (details.kind === "run") return details.workflowName ?? "Run";
    if (details.kind === "job") return "Job";
    if (details.kind === "workflow") return "Workflow";

    return null;
  });
  const referenceNumber = $derived.by(() => {
    if (details.kind === "pull_request") return details.number;
    if (details.kind === "run") return details.runNumber;

    return null;
  });
  const timeLabel = $derived.by(() => {
    if (details.kind !== "run" && details.kind !== "job") return "Updated";
    if (details.status !== "completed") return details.kind === "job" ? "Started" : "Updated";
    if (githubReferenceState(details) === "Failed") return "Failed";

    return "Finished";
  });
</script>

<div class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    <a
      href={details.url}
      target="_blank"
      rel="noopener noreferrer"
      class="flex min-w-0 max-w-full items-center gap-1.5 {GITHUB_CARD_LINK_CLASS}"
    >
      <GithubIcon />
      <span
        class="min-w-0 truncate"
        title={`${owner}/${repo}${headerLabel ? ` · ${headerLabel}` : ""}`}
        >{`${owner}/${repo}${headerLabel ? ` · ${headerLabel}` : ""}`}</span
      >
      {#if referenceNumber}
        <span class="shrink-0">#{referenceNumber}</span>
      {/if}
      {#if details.kind === "repository"}
        <span
          class="inline-flex shrink-0"
          role="img"
          aria-label={details.private ? "Private repository" : "Public repository"}
          title={details.private ? "Private repository" : "Public repository"}
        >
          {#if details.private}
            <Lock class="size-3" aria-hidden="true" />
          {:else}
            <Globe class="size-3" aria-hidden="true" />
          {/if}
        </span>
      {/if}
    </a>
    {#if updatedAt}
      <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground"
        >{timeLabel} {timestamp.time}</span
      >
    {/if}
  </div>

  <div>
    <a
      href={details.url}
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex max-w-full items-center {GITHUB_CARD_LINK_CLASS}"
      aria-label={`Open ${details.title} in GitHub`}
    >
      <p class="line-clamp-2 break-words text-[15px] font-medium leading-[1.3] text-foreground">
        {details.kind === "repository" ? repo : details.title}
      </p>
    </a>
    {#if details.kind === "run"}
      <div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {#if details.headSha}
          <span class="inline-flex items-center gap-1"
            ><GitCommitHorizontal class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="font-mono">{details.headSha.slice(0, 7)}</span></span
          >
        {/if}
        {#if details.pullRequest}
          <span class="inline-flex items-center gap-1"
            ><GitPullRequest class="size-3.5 shrink-0" aria-hidden="true" />
            <span>#{details.pullRequest}</span></span
          >
        {:else if details.headBranch}
          <span class="inline-flex min-w-0 items-center gap-1"
            ><GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="max-w-[24ch] truncate" title={details.headBranch}
              >{details.headBranch}</span
            ></span
          >
        {/if}
        {#if details.actor}
          <span class="truncate" title={details.actor}>by {details.actor}</span>
        {/if}
      </div>
    {:else if description}
      <PreviewExcerpt
        content={description}
        class="mt-1.5 text-[13px] leading-[1.5] text-muted-foreground"
      />
    {/if}
    {#if readme}
      <PreviewExcerpt
        content={readme}
        class="mt-2 text-[13px] leading-[1.5] text-muted-foreground"
      />
    {/if}
    {#if details.kind === "workflow" && details.path}
      <p class="mt-1.5 break-all font-mono text-xs text-muted-foreground">{details.path}</p>
    {/if}
  </div>

  {#if details.kind === "run"}
    <GithubActionJobs {details} {now} />
  {:else if details.kind === "job"}
    <GithubJobSteps {details} />
  {/if}

  <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
    <GithubReferenceMeta {details} {now} />
    {#if details.kind === "job"}
      <a
        href={`https://github.com/${encodeURIComponent(details.owner)}/${encodeURIComponent(details.repo)}/actions/runs/${details.runId}`}
        target="_blank"
        rel="noopener noreferrer"
        class="ml-auto inline-flex min-w-0 max-w-full items-center gap-1 text-muted-foreground {GITHUB_CARD_LINK_CLASS}"
      >
        <span class="min-w-0 truncate" title={details.workflowName ?? "Workflow run"}
          >{details.workflowName ?? "Workflow run"}</span
        >
        {#if details.runNumber}
          <span class="shrink-0">#{details.runNumber}</span>
        {/if}
        <ArrowUpRight class="size-3 shrink-0" aria-hidden="true" />
      </a>
    {/if}
  </div>
</div>
