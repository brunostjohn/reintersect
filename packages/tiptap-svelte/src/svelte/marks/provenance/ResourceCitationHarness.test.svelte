<script lang="ts">
  import type { ProvenanceResourceSource } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorRecordFixture } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { provideDecisionContext } from "./decisionContext.ts";
  import ResourceCitationSource from "./ResourceCitationSource.svelte";
  import { resourceCitationZeroContext } from "./resourceCitationFixtures";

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
  setContext(
    ZERO_CONTEXT_KEY,
    resourceCitationZeroContext(() => ({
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

<ResourceCitationSource {source} {onNavigate} />
