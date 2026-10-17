<script lang="ts">
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import type { IntegrationBlockRow } from "#svelte/nodes/blockUi/context/index.ts";
  import { m } from "@reintersect/copy/messages";
  import { hostModeOf, scheduleStaleRefresh } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { untrack } from "svelte";
  import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    useIntegrationBlockActionsAdapter,
    useIntegrationBlockDataAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import { provideBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { useIntegrationApp } from "#svelte/nodes/externalReference/providers/integration/appAdapter.ts";
  import { provideAudienceSlots } from "#svelte/nodes/integrationBlock/audienceSlot/slots.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import BlockUiTree from "./BlockUiTree.svelte";
  import IntegrationBlockFallback from "./IntegrationBlockFallback.svelte";
  import IntegrationBlockLock from "./IntegrationBlockLock.svelte";

  interface Props {
    attrs: IntegrationBlockAttrs;
    editing: boolean;
  }

  const { attrs, editing }: Props = $props();

  const data = useIntegrationBlockDataAdapter();
  const actions = useIntegrationBlockActionsAdapter();
  const mutations = useContentMutations();
  const app = useIntegrationApp(() => attrs.appId);
  const interactive = useRichContentInteractive();
  const block =
    data?.useBlock(() => ({ blockId: attrs.blockId })) ??
    settledQuery<IntegrationBlockRow | null>();

  const row = $derived(block.current ?? undefined);
  const attribution = $derived(row?.attribution ?? app.current);
  const mode = $derived(
    hostModeOf({ mutationsEnabled: mutations.enabled, editing, readOnly: row?.readOnly === true }),
  );
  const reopen = $derived(
    row?.final && row.reopenable && row.canReopen && actions && mode.kind === "interactive"
      ? () => actions.reopen(row.id)
      : undefined,
  );
  const fromDevInstall = $derived(
    row?.developerMemberId !== undefined && row.developerMemberId !== data?.viewer?.memberId,
  );
  const staleAfter = $derived(
    row && !row.final && mode.kind !== "static" && interactive.current
      ? (row.staleAfter ?? undefined)
      : undefined,
  );

  provideIntegrationBlock({
    blockId: () => attrs.blockId,
    mode: () => mode,
    block: () => row,
    store: new IntegrationBlockStore(untrack(() => attrs.blockId)),
  });
  provideBlockUiFrame(() => ({ attribution, fromDevInstall, inactive: row?.inactive }));
  provideAudienceSlots(() => row?.audienceSlots ?? []);

  $effect(() => {
    const refresh = actions?.refresh;

    if (staleAfter === undefined || !refresh) return;

    return scheduleStaleRefresh({
      staleAfter,
      now: Date.now(),
      refresh: () => refresh(attrs.blockId),
    });
  });
</script>

{#if row}
  <BlockUiTree tree={row.tree}>
    {#snippet fallback()}
      <IntegrationBlockFallback
        title={attrs.title}
        summary={row?.summary || attrs.summary}
        notice={m.integration_blocks_load_failed()}
      />
    {/snippet}
  </BlockUiTree>
  {#if row.final && !row.readOnly}
    <IntegrationBlockLock onReopen={reopen} />
  {/if}
{:else}
  <IntegrationBlockFallback
    title={attrs.title}
    summary={attrs.summary}
    notice={block.status === "error" ? m.integration_blocks_load_failed() : undefined}
  />
{/if}
