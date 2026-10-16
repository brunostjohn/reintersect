<script lang="ts">
  import type { IntegrationToolPart } from "./types";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import {
    useChainItemDetail,
    useChainItemDetailPrefetch,
  } from "$lib/components/agents/parts/itemDetail";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import { useIntegrationBlockPreviews } from "$lib/components/editor/adapters/integrationBlockPreviews.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ActionResult from "./ActionResult.svelte";
  import { copyIntegrationBlock } from "./copyBlock";
  import InsertedBlock from "./InsertedBlock.svelte";
  import IntegrationActivityLine from "./IntegrationActivityLine.svelte";
  import IntegrationRequestCard from "./IntegrationRequestCard.svelte";
  import { insertFailureLine, integrationActivityOf } from "./integrationActivity";
  import { useIntegrationRequest } from "./integrationRequest.svelte";
  import {
    actionOutputOf,
    insertOutputOf,
    integrationToolKindOf,
    settledOutputOf,
  } from "./integrationToolParts";
  import { postPreparedBlock } from "./postBlock";

  interface Props {
    part: IntegrationToolPart;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    conversationId: string;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, conversationId, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);
  const intent = usePrefetchIntent();
  const previews = useIntegrationBlockPreviews();

  const integration = useIntegrationRequest({
    conversationId: () => conversationId,
    toolCallId: () => part.toolCallId,
    part: () => full,
  });

  const kind = $derived(Option.getOrUndefined(integrationToolKindOf(part.type)));
  const circles = useZeroQuery(() =>
    kind?.kind === "insert" ? queries.circles.myCircles() : undefined,
  );
  const wantOpen = $derived(disclosure.intent ?? kind?.kind === "insert");
  const presence = createCollapsiblePresence(() => wantOpen);
  const itemDetail = useChainItemDetail(() => ({
    partIndex,
    enabled:
      integration.awaitingRow ||
      (part.state === "output-available" && (wantOpen || presence.present)),
  }));
  const full = $derived((itemDetail.part as IntegrationToolPart | undefined) ?? part);
  const settledOutput = $derived(settledOutputOf(full));
  const pending = $derived(
    integration.approvalRequest !== undefined || integration.inputRequest !== undefined,
  );
  const names = $derived(kind === undefined ? undefined : integration.apps?.namesFor(kind.slug));
  const activity = $derived(
    kind === undefined
      ? undefined
      : integrationActivityOf({
          kind,
          part: full,
          names: names ?? {},
          approval: integration.approval,
        }),
  );
  const inserted = $derived(
    kind?.kind === "insert" ? Option.getOrUndefined(insertOutputOf(settledOutput)) : undefined,
  );
  const insertedCircle = $derived(
    inserted?.status === "inserted" && inserted.circleId !== undefined
      ? Option.getOrUndefined(
          Array.findFirst(circles.current ?? [], ({ team }) => team?.id === inserted.circleId),
        )?.team
      : undefined,
  );
  const actionResult = $derived(
    kind?.kind === "action" ? Option.getOrUndefined(actionOutputOf(settledOutput)) : undefined,
  );
  const expandable = $derived(
    !pending &&
      integration.approval === undefined &&
      part.state === "output-available" &&
      kind?.kind !== "mcp",
  );
  const open = $derived(
    expandable && wantOpen && (itemDetail.status === "idle" || itemDetail.status === "ready"),
  );
  const failureShown = $derived(
    (integration.awaitingRow || (expandable && wantOpen)) && itemDetail.status === "error",
  );

  useChainItemDetailPrefetch(() => ({ partIndex, active: expandable && intent.active }));
</script>

{#snippet requestCard()}
  <IntegrationRequestCard {integration} />
{/snippet}

{#if activity}
  <ChainStep
    isLast={isLast && !failureShown}
    {open}
    onOpenChange={() => disclosure.set(!wantOpen)}
    busy={wantOpen && itemDetail.status === "loading"}
    {expandable}
    triggerAttachment={intent.attach}
    trailing={pending ? requestCard : undefined}
  >
    <IntegrationActivityLine {activity} {shimmer} />

    {#snippet detail()}
      {#if inserted?.status === "inserted"}
        <InsertedBlock
          output={inserted}
          attribution={integration.apps?.attributionOf(inserted.block.appId)}
          circleName={insertedCircle?.name}
          onPost={() =>
            postPreparedBlock({ prepared: inserted, circleId: insertedCircle?.id, previews })}
          onCopy={() => copyIntegrationBlock(inserted.block)}
        />
      {:else if inserted?.status === "failed"}
        <p class="text-muted-foreground text-[13px] text-pretty">
          {insertFailureLine(inserted.reason)}
        </p>
      {:else if actionResult}
        <ActionResult output={actionResult} appName={names?.appName} />
      {/if}
    {/snippet}
  </ChainStep>
  <StepDetailFailure failed={failureShown} {isLast} onRetry={itemDetail.retry} />
{/if}
