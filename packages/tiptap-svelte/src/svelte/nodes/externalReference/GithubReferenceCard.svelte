<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import GitCommitHorizontal from "@lucide/svelte/icons/git-commit-horizontal";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import Globe from "@lucide/svelte/icons/globe";
  import Lock from "@lucide/svelte/icons/lock";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import Milestone from "@lucide/svelte/icons/milestone";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { cn } from "@reintersect/ui/utils";
  import { String as EffectString } from "effect";
  import { on } from "svelte/events";
  import { formatFileSize } from "#svelte/nodes/file/utils.ts";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import GithubActionJobs from "./GithubActionJobs.svelte";
  import GithubIcon from "./GithubIcon.svelte";
  import GithubJobSteps from "./GithubJobSteps.svelte";
  import { githubReferenceState } from "./GithubPresentation";
  import GithubReferenceAuthor from "./GithubReferenceAuthor.svelte";
  import GithubReferenceMeta from "./GithubReferenceMeta.svelte";
  import GithubStatusIcon from "./GithubStatusIcon.svelte";
  import { githubReadmeDocument } from "./githubReadme";
  import { linearDescriptionDocument } from "./linearDescription";
  import { GITHUB_CARD_LINK_CLASS, REFERENCE_TAG_CLASS } from "./visual";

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
    if (details.kind === "issue" && details.state === "closed")
      return details.closedAt ?? details.updatedAt;
    return "updatedAt" in details ? details.updatedAt : null;
  });
  const owner = $derived(EffectString.capitalize(details.owner));
  const repo = $derived(EffectString.capitalize(details.repo));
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
  const headerText = $derived(`${owner}/${repo}${headerLabel ? ` · ${headerLabel}` : ""}`);
  const referenceNumber = $derived.by(() => {
    if (details.kind === "pull_request" || details.kind === "issue") return details.number;
    if (details.kind === "run") return details.runNumber;

    return null;
  });
  const timeLabel = $derived.by(() => {
    if (details.kind === "issue")
      return details.state === "closed" && details.closedAt
        ? m.common_labels_state_closed()
        : m.common_status_updated();
    if (details.kind !== "run" && details.kind !== "job") return m.common_status_updated();
    if (details.status !== "completed")
      return details.kind === "job"
        ? m.editor_references_github_time_started()
        : m.common_status_updated();
    if (githubReferenceState(details) === "Failed") return m.common_status_failed();

    return m.editor_references_github_time_finished();
  });
  const fileName = $derived(
    details.kind === "file" ? details.path.slice(details.path.lastIndexOf("/") + 1) : null,
  );
  const fileFacts = $derived(
    details.kind === "file"
      ? [details.language, details.size === null ? null : formatFileSize(details.size)]
          .filter(Boolean)
          .join(" · ")
      : "",
  );
  const lastCommit = useTimestamp(() => ({
    time: new Date((details.kind === "file" ? details.lastCommitAt : null) ?? 0),
    live: false,
  }));
  const labels = $derived(
    details.kind === "issue" || details.kind === "pull_request" ? (details.labels ?? []) : [],
  );
  const assignees = $derived(details.kind === "issue" ? (details.assignees ?? []) : []);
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
      <span class="min-w-0 truncate" title={headerText}>{headerText}</span>
      {#if referenceNumber}
        <span class="shrink-0">#{referenceNumber}</span>
      {/if}
      {#if details.kind === "repository"}
        <span
          class="inline-flex shrink-0"
          role="img"
          aria-label={details.private
            ? m.common_labels_private_repository()
            : m.editor_references_github_public_repository()}
          title={details.private
            ? m.common_labels_private_repository()
            : m.editor_references_github_public_repository()}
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
      aria-label={m.editor_references_github_open_title({ title: details.title })}
    >
      <p class="line-clamp-2 break-words text-[15px] font-medium leading-[1.3] text-foreground">
        {#if details.kind === "repository"}
          {repo}
        {:else}
          {fileName ?? details.title}
        {/if}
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
          <span class="truncate" title={details.actor}>
            {m.editor_references_github_by_actor({ actor: details.actor })}
          </span>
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
    {#if (details.kind === "workflow" || details.kind === "file") && details.path}
      <p class="mt-1.5 break-all font-mono text-xs text-muted-foreground">{details.path}</p>
    {/if}
  </div>

  {#if details.kind === "run"}
    <GithubActionJobs {details} {now} />
  {:else if details.kind === "job"}
    <GithubJobSteps {details} />
  {/if}

  {#if labels.length > 0}
    <div class="flex flex-wrap items-center gap-1">
      {#each labels as label (label.name)}
        <span
          class={cn(REFERENCE_TAG_CLASS, "max-w-[16ch] bg-muted text-muted-foreground gap-1.5")}
          title={label.name}
        >
          <span
            class="size-2 shrink-0 rounded-full"
            style:background-color={label.color === null ? "currentColor" : `#${label.color}`}
          ></span>
          <span class="truncate">{label.name}</span>
        </span>
      {/each}
    </div>
  {/if}

  {#if details.kind === "issue"}
    <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
      <span class="inline-flex shrink-0 items-center gap-1.5"
        ><GithubStatusIcon kind="issue" {details} />{githubReferenceState(details)}</span
      >
      <GithubReferenceAuthor login={details.author} avatarUrl={details.authorAvatarUrl} />
      {#if assignees.length > 0}
        <span class="inline-flex min-w-0 items-center gap-1.5"
          ><Users class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="max-w-[22ch] truncate" title={assignees.join(", ")}
            >{assignees.join(", ")}</span
          ></span
        >
      {/if}
      {#if details.milestone}
        <span class="inline-flex min-w-0 items-center gap-1.5"
          ><Milestone class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="max-w-[18ch] truncate" title={details.milestone}
            >{details.milestone}</span
          ></span
        >
      {/if}
      {#if details.commentCount !== null && details.commentCount > 0}
        <span class="inline-flex shrink-0 items-center gap-1.5 tabular-nums"
          ><MessageSquare class="size-3.5 shrink-0" aria-hidden="true" />
          {details.commentCount}</span
        >
      {/if}
    </div>
  {:else if details.kind === "file"}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
      <span class="inline-flex min-w-0 max-w-full items-center gap-1.5"
        ><GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="max-w-[22ch] truncate" title={details.ref}>{details.ref}</span></span
      >
      {#if fileFacts}
        <span class="min-w-0 truncate">{fileFacts}</span>
      {/if}
      {#if details.lastCommitAt}
        <span class="inline-flex shrink-0 items-center gap-1.5"
          ><GitCommitHorizontal class="size-3.5 shrink-0" aria-hidden="true" />
          {m.editor_references_github_last_commit()}
          {lastCommit.time}</span
        >
      {/if}
    </div>
  {:else}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
      <GithubReferenceMeta {details} {now} />
      {#if details.kind === "job"}
        <a
          href={`https://github.com/${encodeURIComponent(details.owner)}/${encodeURIComponent(details.repo)}/actions/runs/${details.runId}`}
          target="_blank"
          rel="noopener noreferrer"
          class="ml-auto inline-flex min-w-0 max-w-full items-center gap-1 text-muted-foreground {GITHUB_CARD_LINK_CLASS}"
        >
          <span
            class="min-w-0 truncate"
            title={details.workflowName ?? m.editor_references_github_workflow_run()}
            >{details.workflowName ?? m.editor_references_github_workflow_run()}</span
          >
          {#if details.runNumber}
            <span class="shrink-0">#{details.runNumber}</span>
          {/if}
          <ArrowUpRight class="size-3 shrink-0" aria-hidden="true" />
        </a>
      {/if}
    </div>
  {/if}
</div>
