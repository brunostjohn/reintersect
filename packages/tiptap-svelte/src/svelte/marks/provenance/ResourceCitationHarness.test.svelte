<script lang="ts">
  import type { ProvenanceResourceSource } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorRecordFixture } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { untrack } from "svelte";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import { provideDecisionContext } from "./decisionContext.ts";
  import ResourceCitationSource from "./ResourceCitationSource.svelte";
  import {
    RESOURCE_CITATION_DATA,
    resourceCitationReferenceData,
  } from "./resourceCitationFixtures";

  interface Props {
    source: ProvenanceResourceSource;
    row?: ConnectorRecordFixture;
    complete?: boolean;
    decisionUpdatedAt?: number;
    onNavigate?: () => void;
  }

  const {
    source,
    row,
    complete = true,
    decisionUpdatedAt,
    onNavigate = () => undefined,
  }: Props = $props();

  provideDecisionContext(() => ({
    post: { title: null },
    decision: decisionUpdatedAt === undefined ? null : { updatedAt: decisionUpdatedAt },
  }));

  let currentRow = $state(untrack(() => row));
  let currentComplete = $state(untrack(() => complete));
  setReferenceDataAdapter(
    resourceCitationReferenceData(() => ({
      row: currentRow,
      complete: currentComplete,
      error: false,
    })),
  );

  export const deliver = (next: ConnectorRecordFixture | undefined) => {
    currentRow = next;
    currentComplete = true;
  };
</script>

<ResourceCitationSource data={RESOURCE_CITATION_DATA} {source} {onNavigate} />
