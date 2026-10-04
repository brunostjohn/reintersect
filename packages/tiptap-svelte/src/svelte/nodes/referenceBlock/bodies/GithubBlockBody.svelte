<script lang="ts">
  import type { ReferenceBlockBodyProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import GitCommitHorizontal from "@lucide/svelte/icons/git-commit-horizontal";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import GithubActionJobs from "#svelte/nodes/externalReference/GithubActionJobs.svelte";
  import GithubJobSteps from "#svelte/nodes/externalReference/GithubJobSteps.svelte";
  import { linearDescriptionDocument } from "#svelte/nodes/externalReference/linearDescription.ts";
  import { REFERENCE_TAG_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import { formatFileSize } from "#svelte/nodes/file/utils.ts";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";

  const { details, now }: ReferenceBlockBodyProps = $props();

  const EXCERPT_CLASS =
    "text-[13px] leading-[1.5] text-muted-foreground [&>p]:line-clamp-3 [&>p]:max-h-[58.5px] [&>p]:[mask-image:none]";
  const META_CLASS =
    "flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[1.4] text-muted-foreground";
  const ITEM_CLASS = "inline-flex min-w-0 max-w-full items-center gap-1.5";

  const github = $derived(details.provider === "github" ? details : undefined);
  const description = $derived(
    github?.description?.trim() ? linearDescriptionDocument(github.description) : null,
  );
  const labels = $derived(
    github?.kind === "issue" || github?.kind === "pull_request" ? (github.labels ?? []) : [],
  );
</script>

{#snippet excerpt()}
  {#if description}
    <PreviewExcerpt content={description} class={EXCERPT_CLASS} />
  {/if}
{/snippet}

{#snippet tags()}
  {#if labels.length > 0}
    <div class="flex flex-wrap items-center gap-1">
      {#each labels as label (label.name)}
        <span
          class={cn(REFERENCE_TAG_CLASS, "max-w-[16ch] gap-1.5 bg-muted text-muted-foreground")}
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
{/snippet}

{#if github}
  <div class="flex min-w-0 flex-col gap-2" data-github-body={github.kind}>
    {#if github.kind === "pull_request"}
      {@render excerpt()}
      {@render tags()}
      {#if github.baseBranch && github.headBranch}
        <p class="{META_CLASS} flex-nowrap">
          <GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="min-w-0 truncate font-mono text-[12px]">
            {github.baseBranch}
            ← {github.headBranch}
          </span>
        </p>
      {/if}
      <p class={META_CLASS}>
        <span class="inline-flex gap-1 tabular-nums"
          ><span class="text-green-700 dark:text-[#3fb950]">+{github.additions}</span
          ><span class="text-red-700 dark:text-[#f85149]">−{github.deletions}</span></span
        >
        <span class="tabular-nums"
          >{m.editor_references_github_changed_files({ count: github.changedFiles })}</span
        >
        {#if github.commentCount}
          <span class="{ITEM_CLASS} tabular-nums"
            ><MessageSquare class="size-3.5 shrink-0" aria-hidden="true" />
            {github.commentCount}</span
          >
        {/if}
      </p>
    {:else if github.kind === "run"}
      <GithubActionJobs details={github} {now} />
      {#if github.headBranch || github.headCommitMessage}
        <p class="{META_CLASS} flex-nowrap">
          {#if github.headBranch}
            <span class="{ITEM_CLASS} shrink-0"
              ><GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
              <span class="max-w-[20ch] truncate font-mono text-[12px]"
                >{github.headBranch}</span
              ></span
            >
          {/if}
          {#if github.headCommitMessage}
            <span class={ITEM_CLASS}
              ><GitCommitHorizontal class="size-3.5 shrink-0" aria-hidden="true" />
              <span class="truncate">{github.headCommitMessage.split("\n")[0]}</span></span
            >
          {/if}
        </p>
      {/if}
    {:else if github.kind === "job"}
      <GithubJobSteps details={github} {now} />
    {:else if github.kind === "issue"}
      {@render excerpt()}
      {@render tags()}
      {#if github.assignees?.length}
        <p class={META_CLASS}>
          <span class={ITEM_CLASS}
            ><Users class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="truncate">{github.assignees.join(", ")}</span></span
          >
        </p>
      {/if}
    {:else if github.kind === "repository"}
      {#if github.description?.trim()}
        <p class="line-clamp-3 text-[13px] leading-[1.5] text-muted-foreground">
          {github.description}
        </p>
      {/if}
      {#if github.language || github.openPrCount !== null}
        <p class={META_CLASS}>
          {#if github.language}
            <span>{github.language}</span>
          {/if}
          {#if github.openPrCount !== null}
            <span class="{ITEM_CLASS} tabular-nums"
              ><GitPullRequest class="size-3.5 shrink-0" aria-hidden="true" />
              {m.editor_references_github_open_pull_requests({
                count: github.openPrCount,
              })}</span
            >
          {/if}
        </p>
      {/if}
    {:else if github.kind === "file"}
      <p class="break-all font-mono text-[12px] leading-[1.5] text-muted-foreground">
        {github.path}
      </p>
      {#if github.language || github.size !== null}
        <p class={META_CLASS}>
          {#if github.language}
            <span>{github.language}</span>
          {/if}
          {#if github.size !== null}
            <span class="tabular-nums">{formatFileSize(github.size)}</span>
          {/if}
        </p>
      {/if}
    {:else if github.kind === "workflow" && github.path}
      <p class="break-all font-mono text-[12px] leading-[1.5] text-muted-foreground">
        {github.path}
      </p>
    {/if}
  </div>
{/if}
