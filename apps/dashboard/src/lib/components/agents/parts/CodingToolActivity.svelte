<script lang="ts">
  import type { CodingToolPart, PullRequestOutput } from "./codingActivity";
  import { m } from "@reintersect/copy/messages";
  import { analytics } from "$lib/analytics";
  import ChainStep from "./ChainStep.svelte";
  import CommandActivity from "./CommandActivity.svelte";
  import CommitCard from "./CommitCard.svelte";
  import {
    getCodingToolError,
    getCodingToolName,
    getCommitOutput,
    getOpenedRepositoryOutput,
    getPullRequestOutput,
    getPullRequestStatusOutput,
  } from "./codingActivity";
  import { getCodingActivityIcon, getCodingActivityLabelParts } from "./codingLabels";
  import FileChangeActivity from "./FileChangeActivity.svelte";
  import PartActivity from "./PartActivity.svelte";
  import PullRequestCard from "./PullRequestCard.svelte";
  import RepositorySetupActivity from "./RepositorySetupActivity.svelte";

  interface Props {
    part: CodingToolPart;
    isLast: boolean;
    shimmer: boolean;
    conversationId?: string;
  }

  const { part, isLast, shimmer, conversationId }: Props = $props();

  const name = $derived(getCodingToolName(part));
  const fileMutation = $derived(
    part.state === "output-available" &&
      (name === "EditFile" || name === "CreateFile" || name === "DeleteFile"),
  );
  const command = $derived(name === "RunCommand" || name === "StartCommand" || name === "RunCode");
  const commit = $derived(getCommitOutput(part));
  const repository = $derived(getOpenedRepositoryOutput(part));
  const pullRequestStatus = $derived(
    name === "CheckPullRequest" ? getPullRequestStatusOutput(part) : undefined,
  );
  const pullRequest = $derived(
    name === "CheckPullRequest" ? undefined : getPullRequestOutput(part),
  );
  const toolError = $derived(getCodingToolError(part));
  const toolErrorReference = $derived(
    toolError === undefined
      ? undefined
      : [toolError.code, toolError.correlationId].filter(Boolean).join(" · "),
  );
  const icon = $derived.by(() => {
    if (part.state === "output-error") return { type: "alert" } as const;
    if (part.state === "output-denied") return { type: "ban" } as const;

    return getCodingActivityIcon(name);
  });
  const labelParts = $derived(getCodingActivityLabelParts(part));
  const activity = $derived({
    icon,
    label: labelParts.map(({ text }) => text).join(""),
    labelParts,
  });

  let userExpanded = $state<boolean | null>(null);
  const open = $derived(userExpanded ?? Boolean(commit || pullRequest || pullRequestStatus));

  const trackPullRequestLinkClick = (output: PullRequestOutput) => {
    if (!conversationId) return;

    analytics.capture("agent_coding_pull_request_link_clicked", {
      conversation_id: conversationId,
      pull_request_number: output.number,
    });
  };
</script>

{#if fileMutation}
  <FileChangeActivity {part} {isLast} {shimmer} />
{:else if command}
  <CommandActivity {part} {isLast} {shimmer} {conversationId} />
{:else if repository}
  <RepositorySetupActivity {part} {repository} {isLast} {shimmer} {conversationId} />
{:else}
  {#snippet detail()}
    {#if commit}
      <CommitCard {commit} />
    {:else if pullRequest}
      <PullRequestCard {pullRequest} onLinkClick={() => trackPullRequestLinkClick(pullRequest)} />
    {:else if pullRequestStatus}
      <PullRequestCard status={pullRequestStatus} />
    {:else if toolError}
      <div
        class="bg-muted/30 rounded-md border px-3 py-2 text-xs"
        data-coding-tool-error
        title={toolErrorReference}
      >
        {#if toolError.path}
          <code class="text-muted-foreground mb-2 block min-w-0 truncate font-mono">
            {toolError.path}
          </code>
        {/if}
        <p class="text-foreground">{toolError.message}</p>

        {#if toolError.expectedHash || toolError.currentHash}
          <dl
            class="text-muted-foreground mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono text-[11px]"
          >
            {#if toolError.expectedHash}
              <dt>{m.agents_activity_tool_error_version_read()}</dt>
              <dd class="truncate">{toolError.expectedHash}</dd>
            {/if}
            {#if toolError.currentHash}
              <dt>{m.agents_activity_tool_error_version_now()}</dt>
              <dd class="truncate">{toolError.currentHash}</dd>
            {/if}
          </dl>
        {/if}

        {#if toolError.context}
          <pre
            class="bg-background text-muted-foreground mt-2 overflow-x-auto rounded border px-2 py-1.5 font-mono text-[11px]"
          >{toolError.context}</pre>
        {/if}

        {#if toolError.similarPaths?.length}
          <p class="text-muted-foreground mt-2">{m.agents_activity_tool_error_similar_paths()}</p>
          <ul class="mt-1 space-y-0.5">
            {#each toolError.similarPaths as similarPath (similarPath)}
              <li><code class="text-foreground font-mono text-[11px]">{similarPath}</code></li>
            {/each}
          </ul>
        {/if}

        {#if toolError.acceptedForms?.length}
          <p class="text-muted-foreground mt-2">{m.agents_activity_tool_error_allowed_values()}</p>
          <ul class="mt-1 space-y-0.5">
            {#each toolError.acceptedForms as acceptedForm (acceptedForm)}
              <li><code class="text-foreground font-mono text-[11px]">{acceptedForm}</code></li>
            {/each}
          </ul>
        {/if}

        {#if toolError.suggestedRecovery}
          <p class="text-muted-foreground mt-2">{toolError.suggestedRecovery}</p>
        {/if}

        {#if toolError.correlationId}
          <code class="text-muted-foreground mt-2 block font-mono text-[11px]">
            {m.agents_activity_tool_error_support_reference({
              correlationId: toolError.correlationId,
            })}
          </code>
        {/if}
      </div>
    {/if}
  {/snippet}

  <ChainStep
    {isLast}
    expandable={Boolean(commit || pullRequest || pullRequestStatus || toolError)}
    {detail}
    {open}
    onOpenChange={(next) => (userExpanded = next)}
  >
    <PartActivity {activity} {shimmer} />
  </ChainStep>
{/if}
