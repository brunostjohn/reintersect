<script lang="ts">
  import type { CodingToolPart, StreamedPullRequestOutput } from "./codingActivity";
  import { m } from "@reintersect/copy/messages";
  import { analytics } from "$lib/analytics";
  import { nestedDisclosureKey, useDisclosure } from "$lib/components/agents/disclosure";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ChainStep from "./ChainStep.svelte";
  import CommandActivity from "./CommandActivity.svelte";
  import CommitCard from "./CommitCard.svelte";
  import {
    getCodingToolError,
    getCodingToolName,
    getCodingToolPart,
    getCommitOutput,
    getOpenedRepositoryOutput,
    getPullRequestOutput,
    getPullRequestStatusOutput,
  } from "./codingActivity";
  import { getCodingActivityIcon, getCodingActivityLabelParts } from "./codingLabels";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import FileChangeActivity from "./FileChangeActivity.svelte";
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetail";
  import PartActivity from "./PartActivity.svelte";
  import PullRequestCard from "./PullRequestCard.svelte";
  import RepositorySetupActivity from "./RepositorySetupActivity.svelte";
  import StepDetailFailure from "./StepDetailFailure.svelte";

  interface Props {
    part: CodingToolPart;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    conversationId?: string;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, conversationId, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);
  const filesDisclosure = useDisclosure(() => nestedDisclosureKey(disclosureKey, "commit-files"));
  const detailIntent = usePrefetchIntent();
  const filesIntent = usePrefetchIntent();

  const name = $derived(getCodingToolName(part));
  const fileMutation = $derived(
    part.state === "output-available" &&
      (name === "EditFile" ||
        name === "CreateFile" ||
        name === "DeleteFile" ||
        name === "WriteFile"),
  );
  const command = $derived(name === "RunCommand" || name === "StartCommand" || name === "RunCode");
  const repository = $derived(getOpenedRepositoryOutput(part));
  const card = $derived(
    Boolean(
      getCommitOutput(part) ||
        (name === "CheckPullRequest"
          ? getPullRequestStatusOutput(part)
          : getPullRequestOutput(part)),
    ),
  );
  const expandable = $derived(
    !(fileMutation || command || repository) && (card || Boolean(getCodingToolError(part))),
  );

  const wantOpen = $derived(expandable && (disclosure.intent ?? card));
  const wantDetail = $derived(card ? (filesDisclosure.intent ?? false) : wantOpen);
  const detailPresence = createCollapsiblePresence(() => wantOpen);
  const detail = useChainItemDetail(() => ({
    partIndex,
    enabled: wantDetail && (wantOpen || detailPresence.present),
  }));

  useChainItemDetailPrefetch(() => ({
    partIndex,
    active: card ? filesIntent.active : expandable && detailIntent.active,
  }));

  const shownPart = $derived(getCodingToolPart(detail.part) ?? part);
  const commit = $derived(getCommitOutput(shownPart));
  const pullRequestStatus = $derived(
    name === "CheckPullRequest" ? getPullRequestStatusOutput(shownPart) : undefined,
  );
  const pullRequest = $derived(
    name === "CheckPullRequest" ? undefined : getPullRequestOutput(shownPart),
  );
  const toolError = $derived(getCodingToolError(shownPart));
  const toolErrorReference = $derived(
    toolError === undefined
      ? undefined
      : [toolError.code, toolError.correlationId].filter(Boolean).join(" · "),
  );
  const icon = $derived.by(() => {
    if (part.stopped === true) return { type: "ban" } as const;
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

  const detailLoading = $derived(detail.status === "loading");
  const detailFailed = $derived(detail.status === "error");
  const open = $derived(wantOpen && (card || !(detailLoading || detailFailed)));
  const failureShown = $derived(wantOpen && detailFailed);
  const filesCut = $derived(
    commit?.filesTruncated === true &&
      commit.filesChanged !== undefined &&
      (commit.files ?? []).length < commit.filesChanged &&
      detail.part === undefined &&
      "hasDetail" in part &&
      part.hasDetail === true,
  );
  const moreFiles = $derived(
    filesCut
      ? {
          load: () => filesDisclosure.set(true),
          loading: detail.status === "loading",
          attach: filesIntent.attach,
        }
      : undefined,
  );

  const trackPullRequestLinkClick = (output: StreamedPullRequestOutput) => {
    if (!conversationId) return;

    analytics.capture("agent_coding_pull_request_link_clicked", {
      conversation_id: conversationId,
      pull_request_number: output.number,
    });
  };
</script>

{#if fileMutation}
  <FileChangeActivity {part} {partIndex} {isLast} {shimmer} {disclosureKey} />
{:else if command}
  <CommandActivity {part} {partIndex} {isLast} {shimmer} {conversationId} {disclosureKey} />
{:else if repository}
  <RepositorySetupActivity
    {part}
    {partIndex}
    {repository}
    {isLast}
    {shimmer}
    {conversationId}
    {disclosureKey}
  />
{:else}
  {#snippet detailContent()}
    {#if commit}
      <CommitCard
        {commit}
        disclosureKey={nestedDisclosureKey(disclosureKey, "commit")}
        {moreFiles}
      />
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
    isLast={isLast && !failureShown}
    {expandable}
    detail={detailContent}
    {open}
    onOpenChange={() => disclosure.set(!wantOpen)}
    busy={!card && wantOpen && detailLoading}
    triggerAttachment={card ? undefined : detailIntent.attach}
  >
    <PartActivity {activity} {shimmer} />
  </ChainStep>
  <StepDetailFailure failed={failureShown} {isLast} onRetry={detail.retry} />
{/if}
