<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorRecordFixture } from "./connectorRecordFixtures";
  import type { ExternalReferenceAdapter, ReferenceFallback } from "./types";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceZeroContext } from "./connectorRecordFixtures";
  import { useConnectorReference } from "./useConnectorReference.svelte.ts";

  interface Props {
    adapter: ExternalReferenceAdapter;
    orgId: string;
    attrs: ExternalReferenceAttrs;
    row?: ConnectorRecordFixture;
    complete?: boolean;
    fallback?: ReferenceFallback;
  }

  const { adapter, orgId, attrs, row, complete = true, fallback }: Props = $props();

  setExternalReferenceAdapter(untrack(() => adapter));
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => ({ orgId, row, complete })),
  );

  let previewing = $state(false);

  export const reference = useConnectorReference(() => attrs, {
    preview: () => previewing,
    fallback: () => fallback,
  });

  export const open = () => {
    previewing = true;
  };
</script>

<output data-status={reference.status} data-fetching={reference.fetching}></output>
