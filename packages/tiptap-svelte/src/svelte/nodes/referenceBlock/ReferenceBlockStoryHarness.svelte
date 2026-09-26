<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ReferenceContextRow } from "@reintersect/zero";
  import type { ReintersectQueryName } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import type { ReferenceStoryMode } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import type { ReferenceBlockAction } from "./types";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { referenceZeroContext } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import {
    createReferenceStoryAdapter,
    referenceStoryZero,
  } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import ReferenceBlock from "./ReferenceBlock.svelte";
  import { referenceContextsByKey, setReferenceHost } from "./referenceHost";

  interface Props {
    mode: ReferenceStoryMode;
    details: ExternalReferenceDetails;
    contexts?: ReadonlyArray<ReferenceContextRow>;
    reintersectRows?: Readonly<Partial<Record<ReintersectQueryName, unknown>>>;
    editable?: boolean;
    selected?: boolean;
    onAction?: (action: ReferenceBlockAction) => void;
  }

  const {
    mode,
    details,
    contexts = [],
    reintersectRows,
    editable = false,
    selected = false,
    onAction,
  }: Props = $props();

  const UNRESOLVED_MODES: ReadonlySet<ReferenceStoryMode> = new Set(["loading", "placeholder"]);

  const attrs = $derived({
    provider: details.provider,
    identifier: referenceProviders[details.provider].detailIdentity(details).identifier,
    url: details.url ?? "",
    title: null,
  });
  const contextMap = $derived(referenceContextsByKey(contexts));

  setRichContentInteractive(() => true);
  if (!UNRESOLVED_MODES.has(untrack(() => mode))) {
    setExternalReferenceAdapter(
      createReferenceStoryAdapter(
        untrack(() => mode),
        untrack(() => details),
      ),
    );
  }
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => ({ ...referenceStoryZero(mode, details), reintersectRows })),
  );
  setReferenceHost(() => ({ postId: "post_1", hostKey: "post", contexts: () => contextMap }));
</script>

<div class="flex flex-col gap-8 bg-background p-4 text-foreground">
  <div class="w-[640px] max-w-full">
    <ReferenceBlock {attrs} {editable} {selected} {onAction} />
  </div>
  <div class="max-w-[360px]">
    <ReferenceBlock {attrs} {editable} {selected} {onAction} />
  </div>
</div>
