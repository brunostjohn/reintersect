<script lang="ts">
  import type { ProvenanceResourceSource } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorResourceRow } from "#svelte/nodes/externalReference/connectorRow.ts";
  import Bot from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";
  import {
    connectorResourceProviderOfTarget,
    connectorResourceStateOf,
    targetOfConnectorResource,
    withoutTypographicDashes,
  } from "@reintersect/effect/schema";
  import { quoteRange, textDocument } from "@reintersect/tiptap/isomorphic";
  import { useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { Option } from "effect";
  import { connectorRecordOfRow } from "#svelte/nodes/externalReference/connectorRow.ts";
  import { linearDescriptionDocument } from "#svelte/nodes/externalReference/linearDescription.ts";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import { REFERENCE_PILL_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import CitationExcerpt from "./CitationExcerpt.svelte";
  import { citationExcerptText } from "./citationExcerpt";
  import { useDecisionContext } from "./decisionContext.ts";
  import ResourceCitationVia from "./ResourceCitationVia.svelte";
  import { resourcePartLabel } from "./resourceCitation.ts";

  interface Props {
    source: ProvenanceResourceSource;
    onNavigate: () => void;
  }

  const { source, onNavigate }: Props = $props();

  const isPhone = useIsPhone();
  const decisionContext = useDecisionContext();
  const rowQuery = useZeroQuery(
    () =>
      queries.connectorResources.byRef({
        provider: connectorResourceProviderOfTarget(source.provider),
        externalRef: source.ref,
        url: "",
      }),
    { ttl: "1m" },
  );
  const row = $derived(rowQuery.current as ConnectorResourceRow | undefined);
  const record = $derived(row ? connectorRecordOfRow(row) : undefined);
  const provider = $derived(referenceProviders[source.provider]);
  const Icon = $derived(provider.Icon);
  const title = $derived(withoutTypographicDashes(row?.title ?? source.label));
  const resourceTarget = $derived(
    Option.getOrUndefined(
      targetOfConnectorResource({
        provider: connectorResourceProviderOfTarget(source.provider),
        externalRef: source.ref,
        url: source.url,
      }),
    ),
  );
  const resourceCopy = $derived(
    provider.cardCopy({
      provider: source.provider,
      identifier: resourceTarget?.identifier ?? source.ref,
      url: resourceTarget?.url ?? source.url,
      title: source.label,
    }),
  );
  const state = $derived(
    record && source.provider !== "granola" && record.syncedAt !== null
      ? connectorResourceStateOf(record)
      : undefined,
  );
  const gone = $derived(row?.goneAt != null);
  const decisionTimestamp = $derived(decisionContext?.().decision?.updatedAt);
  const editedSinceDecision = $derived(
    row?.externalUpdatedAt != null &&
      decisionTimestamp != null &&
      row.externalUpdatedAt > decisionTimestamp,
  );
  const href = $derived(source.part.url ?? row?.url ?? source.url);
  const partLabel = $derived(resourcePartLabel(source.part, source.provider));
  const excerpt = $derived.by(() => {
    const content = linearDescriptionDocument(source.excerpt ?? source.quote, source.quote);
    return citationExcerptText(content) === "" ? textDocument(source.quote) : content;
  });
  const quote = $derived(
    quoteRange(citationExcerptText(excerpt), source.quote) !== null
      ? source.quote
      : citationExcerptText(linearDescriptionDocument(source.quote)),
  );
  const navigationLabel = $derived(
    m.editor_provenance_resource_open_label({ resource: title, provider: provider.label }),
  );
</script>

<div class="relative flex gap-2.5 rounded-[9px] px-2.5 py-2 transition-colors hover:bg-muted/60">
  <div class="flex w-5 shrink-0 flex-col items-center">
    <span
      class="flex size-5 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5"
    >
      <Icon />
    </span>
    <div class="mb-px mt-1.5 w-px flex-1 bg-muted-foreground/35" aria-hidden="true"></div>
  </div>

  <div class="min-w-0 flex-1">
    <div class="flex min-h-5 items-center gap-[7px] text-xs">
      <span class="min-w-0 truncate font-medium text-foreground/75" class:line-through={gone}>
        {title}
      </span>
      {#if gone}
        <span class={REFERENCE_PILL_CLASS}>{m.editor_references_chip_removed()}</span>
      {:else if state}
        <span class={REFERENCE_PILL_CLASS}>{state.label}</span>
      {/if}
      {#if isPhone.current}
        <a
          {href}
          target="_blank"
          rel="noopener noreferrer"
          onclick={onNavigate}
          aria-label={navigationLabel}
          class="-my-1 -mr-1 ml-auto inline-flex min-h-8 shrink-0 items-center px-1 text-xs font-medium text-brand-500 no-underline transition-colors hover:text-brand-600 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {m.common_actions_open()}
        </a>
      {/if}
    </div>

    <p
      class="mt-1 flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground"
    >
      {#if source.part.bot}
        <Bot
          class="size-3 shrink-0"
          aria-label={m.editor_provenance_resource_automated_comment()}
        />
      {/if}
      {partLabel}
    </p>

    <p class="mt-1"><CitationExcerpt content={excerpt} {quote} /></p>

    {#if editedSinceDecision}
      <p class="mt-1 text-xs text-muted-foreground">
        {m.editor_provenance_edited_since_decision()}
      </p>
    {/if}

    {#if gone}
      <p class="mt-1 text-xs text-muted-foreground">{resourceCopy.removed}</p>
    {/if}

    {#if source.via !== null}
      <ResourceCitationVia via={source.via} {onNavigate} />
    {/if}
  </div>

  {#if !isPhone.current}
    <a
      {href}
      target="_blank"
      rel="noopener noreferrer"
      onclick={onNavigate}
      aria-label={navigationLabel}
      class="absolute inset-0 rounded-[9px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    ></a>
  {/if}
</div>
