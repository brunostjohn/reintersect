<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorRecordFixture } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import type { ReferenceBlockAction, ReferenceContextData } from "./types";
  import { untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { referenceFixtureData } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import ReferenceBlock from "./ReferenceBlock.svelte";
  import { referenceContextsByKey, setReferenceHost } from "./referenceHost";
  import StaticReferenceBlock from "./StaticReferenceBlock.svelte";

  interface Props {
    adapter?: ExternalReferenceAdapter;
    orgId: string;
    attrs: ExternalReferenceAttrs;
    row?: ConnectorRecordFixture;
    complete?: boolean;
    contexts?: ReadonlyArray<ReferenceContextData>;
    editable?: boolean;
    selected?: boolean;
    variant?: "interactive" | "static";
    onAction?: (action: ReferenceBlockAction) => void;
  }

  const {
    adapter,
    orgId,
    attrs,
    row,
    complete = true,
    contexts = [],
    editable = false,
    selected = false,
    variant = "interactive",
    onAction,
  }: Props = $props();

  const provided = untrack(() => adapter);
  if (provided) setExternalReferenceAdapter(provided);
  setMentionAdapter({ search: () => Promise.resolve([]) });
  setRichContentInteractive(() => true);
  setReferenceDataAdapter(referenceFixtureData(() => ({ orgId, row, complete })));
  setReferenceHost(() => ({
    postId: "post_1",
    hostKey: "post",
    contexts: () => referenceContextsByKey(contexts),
  }));
</script>

{#if variant === "static"}
  <StaticReferenceBlock {attrs} />
{:else}
  <ReferenceBlock {attrs} {editable} {selected} {onAction} />
{/if}
