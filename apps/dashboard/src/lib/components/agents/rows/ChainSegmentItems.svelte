<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { SubagentChainRow } from "$lib/components/agents/harness/subagentGroups";
  import type { HarnessItemOptions } from "$lib/components/agents/harness/types";
  import type { StepReveal } from "$lib/components/agents/motion";
  import type { ChainPartItem } from "$lib/components/agents/parts/chainGroups";
  import type {
    ChainPart,
    IndexedChainPart,
    IndexedViewChainPart,
  } from "$lib/components/agents/parts/types";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { AppBuilderToolStep, isAppBuilderToolPart } from "$lib/components/agents/appBuilder";
  import { partDisclosureKey } from "$lib/components/agents/disclosure";
  import HarnessStep from "$lib/components/agents/harness/HarnessStep.svelte";
  import { harnessChainItems } from "$lib/components/agents/harness/harnessItems";
  import SubagentGroupActivity from "$lib/components/agents/harness/SubagentGroupActivity.svelte";
  import { groupSubagents } from "$lib/components/agents/harness/subagentGroups";
  import {
    HostedRepositoryToolStep,
    isHostedRepositoryToolPart,
  } from "$lib/components/agents/hostedRepositories";
  import { IntegrationToolStep, isIntegrationToolPart } from "$lib/components/agents/integrations";
  import AssetReadGroupActivity from "$lib/components/agents/parts/AssetReadGroupActivity.svelte";
  import { groupAssetReads } from "$lib/components/agents/parts/assetReadGroups";
  import BrowserGroupActivity from "$lib/components/agents/parts/BrowserGroupActivity.svelte";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import CodingToolActivity from "$lib/components/agents/parts/CodingToolActivity.svelte";
  import CommandGroupActivity from "$lib/components/agents/parts/CommandGroupActivity.svelte";
  import { groupCodingChainParts } from "$lib/components/agents/parts/chainGroups";
  import { getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
  import ExplorationGroupActivity from "$lib/components/agents/parts/ExplorationGroupActivity.svelte";
  import FileChangeGroupActivity from "$lib/components/agents/parts/FileChangeGroupActivity.svelte";
  import MultiChoicePart from "$lib/components/agents/parts/MultiChoicePart.svelte";
  import MultiExecutePart from "$lib/components/agents/parts/MultiExecutePart.svelte";
  import ReadGroupActivity from "$lib/components/agents/parts/ReadGroupActivity.svelte";
  import Reasoning from "$lib/components/agents/parts/Reasoning.svelte";
  import ReasoningGroupActivity from "$lib/components/agents/parts/ReasoningGroupActivity.svelte";
  import { groupHeadedReasoning } from "$lib/components/agents/parts/reasoningGroups";
  import SearchConnectorToolsPart from "$lib/components/agents/parts/SearchConnectorToolsPart.svelte";

  const NO_FULL_PARTS: ReadonlyMap<number, ChainPart> = new Map();

  interface Props {
    items: readonly IndexedChainPart[];
    fullParts?: ReadonlyMap<number, ChainPart>;
    chainActive: boolean;
    open: boolean;
    nowMs: number;
    conversationId: string;
    reveal?: StepReveal;
    harness?: HarnessItemOptions;
  }

  const {
    items,
    fullParts = NO_FULL_PARTS,
    chainActive,
    open,
    nowMs,
    conversationId,
    reveal,
    harness,
  }: Props = $props();

  const fullToolParts = $derived(
    new Map(Array.filter([...fullParts], ([, part]) => part.type !== "reasoning")),
  );
  const chainItems = $derived(
    harness === undefined
      ? items
      : harnessChainItems(items, { ...harness, fullParts: fullToolParts }),
  );
  const rows = $derived(
    groupSubagents(groupAssetReads(groupHeadedReasoning(groupCodingChainParts(chainItems)))),
  );

  const itemKey = ({ part, partIndex }: IndexedViewChainPart) =>
    "toolCallId" in part ? `${partIndex}:${part.toolCallId}` : String(partIndex);

  const rowKey = (row: SubagentChainRow) =>
    row.kind === "part" ? itemKey(row) : `${row.kind}-${itemKey(row.parts[0])}`;

  untrack(() => reveal?.listMounted(Array.map(rows, rowKey)));

  const revealIfStreamed =
    (row: SubagentChainRow): Attachment<HTMLElement> =>
    (node) => {
      const isNew = reveal?.isNew(rowKey(row)) ?? false;
      const streamed = untrack(() => chainActive && fullParts.has(row.partIndex));

      if (isNew && streamed) node.classList.add("animate-chain-step-reveal");
    };

  const groupDisclosureKey = ({ kind, parts }: Exclude<SubagentChainRow, ChainPartItem>) =>
    `${kind}-${partDisclosureKey(parts[0])}`;
</script>

{#snippet chainPartStep(row: ChainPartItem, isLast: boolean, shimmer: boolean)}
  {@const { partIndex } = row}
  {@const part = harness === undefined ? (fullParts.get(partIndex) ?? row.part) : row.part}
  {@const codingPart = getCodingToolPart(part)}
  {@const disclosureKey = partDisclosureKey(row)}
  {#if part.type === "harness-step"}
    <HarnessStep {part} {partIndex} {isLast} {shimmer} {disclosureKey} />
  {:else if part.type === "tool-multiChoice"}
    <MultiChoicePart {part} {partIndex} {isLast} {shimmer} {disclosureKey} />
  {:else if part.type === "tool-ExecuteConnectorTools"}
    <MultiExecutePart {part} {partIndex} {isLast} {shimmer} {conversationId} {disclosureKey} />
  {:else if part.type === "tool-SearchConnectorTools"}
    <SearchConnectorToolsPart {part} {isLast} {shimmer} {disclosureKey} />
  {:else if isIntegrationToolPart(part)}
    <IntegrationToolStep {part} {partIndex} {isLast} {shimmer} {conversationId} {disclosureKey} />
  {:else if isAppBuilderToolPart(part)}
    <AppBuilderToolStep {part} {isLast} {shimmer} {conversationId} />
  {:else if isHostedRepositoryToolPart(part)}
    <HostedRepositoryToolStep {part} {isLast} {shimmer} {disclosureKey} />
  {:else if codingPart}
    <CodingToolActivity
      part={codingPart}
      {partIndex}
      {isLast}
      {shimmer}
      {conversationId}
      {disclosureKey}
    />
  {:else}
    <ChainStep {isLast}>
      <ChainPartActivity {part} {shimmer} />
    </ChainStep>
  {/if}
{/snippet}

{#each rows as row, index (rowKey(row))}
  {@const isLast = index === rows.length - 1}
  {@const shimmer = chainActive && open && isLast}
  <div class="[contain:layout_style]" {@attach revealIfStreamed(row)}>
    {#if row.kind === "subagents"}
      <SubagentGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "reads"}
      <ReadGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "mutations"}
      <FileChangeGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "exploration"}
      <ExplorationGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "browser"}
      <BrowserGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "commands"}
      <CommandGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        {conversationId}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "assetReads"}
      <AssetReadGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        live={chainActive}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "reasoningRun"}
      <Reasoning
        parts={row.parts}
        {isLast}
        {shimmer}
        nowMs={Array.lastNonEmpty(row.parts).part.state === "streaming" ? nowMs : undefined}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else if row.kind === "reasoning"}
      <ReasoningGroupActivity
        parts={row.parts}
        {isLast}
        {shimmer}
        disclosureKey={groupDisclosureKey(row)}
      />
    {:else}
      {@render chainPartStep(row, isLast, shimmer)}
    {/if}
  </div>
{/each}
