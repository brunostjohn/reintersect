<script lang="ts">
  import type { CodingToolName } from "./codingActivity";
  import type { FileChangeEntry } from "./codingFileChanges";
  import type { CodingLabelSegment } from "./codingLabels";
  import { m } from "@reintersect/copy/messages";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import AgentDiffBlock from "./AgentDiffBlock.svelte";
  import ChainStep from "./ChainStep.svelte";
  import { getCodingToolPart } from "./codingActivity";
  import { fileChangeHasHunks, fileChangePatch, fileChangeSnippet } from "./codingFileChanges";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetail";
  import PartActivity from "./PartActivity.svelte";
  import StepDetailFailure from "./StepDetailFailure.svelte";

  interface Props {
    change: FileChangeEntry;
    operation: CodingToolName;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { change, operation, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);
  const detailIntent = usePrefetchIntent();

  const FILE_CHANGE_VERBS = {
    created: m.agents_activity_file_created(),
    deleted: m.agents_activity_file_deleted(),
    modified: m.agents_activity_file_edited(),
    renamed: m.agents_activity_file_renamed(),
  } as const;

  const baseName = (path: string) => path.split("/").at(-1) ?? path;

  const fileName = $derived(baseName(change.path));
  const editing = $derived(operation === "EditFile");
  const labelParts: CodingLabelSegment[] = $derived(
    change.status === "renamed" && change.previousPath
      ? [
          { text: `${FILE_CHANGE_VERBS.renamed} `, kind: "text" },
          { text: baseName(change.previousPath), kind: "subject" },
          { text: " → ", kind: "text" },
          { text: fileName, kind: "subject" },
          { text: ".", kind: "text" },
        ]
      : [
          { text: `${FILE_CHANGE_VERBS[change.status]} `, kind: "text" },
          { text: fileName, kind: "subject" },
          { text: ".", kind: "text" },
        ],
  );
  const activity = $derived({
    icon: { type: editing ? "pencil" : "file" } as const,
    label: labelParts.map(({ text }) => text).join(""),
    labelParts,
  });
  const expandable = $derived(change.binary || fileChangeHasHunks(change));
  const needsDetail = $derived(!(change.binary || "patch" in change));

  const wantOpen = $derived(disclosure.intent ?? false);
  const detailPresence = createCollapsiblePresence(() => wantOpen);
  const detail = useChainItemDetail(() => ({
    partIndex,
    enabled: needsDetail && (wantOpen || detailPresence.present),
  }));

  useChainItemDetailPrefetch(() => ({ partIndex, active: needsDetail && detailIntent.active }));

  const codingDetail = $derived(getCodingToolPart(detail.part));
  const patch = $derived(fileChangePatch({ change, detail: codingDetail }));
  const snippet = $derived(fileChangeSnippet({ change, detail: codingDetail }));
  const detailLoading = $derived(detail.status === "loading");
  const detailFailed = $derived(detail.status === "error");
  const open = $derived(wantOpen && !(detailLoading || detailFailed));
  const failureShown = $derived(wantOpen && detailFailed);
</script>

{#snippet detailContent()}
  {#if change.binary}
    <p class="text-muted-foreground py-2 text-xs">{m.agents_activity_file_binary_no_diff()}</p>
  {:else if patch}
    <AgentDiffBlock
      {patch}
      path={change.path}
      additions={change.additions}
      deletions={change.deletions}
      lineNumbers={!snippet}
    />
  {/if}
{/snippet}

{#snippet suffix()}
  {#if change.binary}
    <span class="text-muted-foreground rounded-full border px-1.5 text-[11px] leading-4">
      {m.agents_activity_file_binary()}
    </span>
  {:else}
    {#if (change.additions ?? 0) > 0}
      <span class="font-mono text-[13px] text-emerald-800 tabular-nums dark:text-emerald-400">
        +{change.additions}
      </span>
    {/if}
    {#if (change.deletions ?? 0) > 0}
      <span class="font-mono text-[13px] text-red-700 tabular-nums dark:text-red-400">
        −{change.deletions}
      </span>
    {/if}
  {/if}
{/snippet}

<ChainStep
  isLast={isLast && !failureShown}
  {expandable}
  detail={detailContent}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && detailLoading}
  triggerAttachment={detailIntent.attach}
>
  <PartActivity {activity} {shimmer} {suffix} />
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={detail.retry} />
