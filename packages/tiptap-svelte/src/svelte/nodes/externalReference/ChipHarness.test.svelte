<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorRecordFixture } from "./connectorRecordFixtures";
  import type { ExternalReferenceAdapter, ReferenceEditAction } from "./types";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceZeroContext } from "./connectorRecordFixtures";
  import ReferenceChip from "./ReferenceChip.svelte";

  interface Props {
    adapter: ExternalReferenceAdapter;
    orgId: string;
    attrs: ExternalReferenceAttrs;
    row?: ConnectorRecordFixture;
    size?: "inline" | "compact";
    editable?: boolean;
    onAction?: (action: ReferenceEditAction) => void;
    onOpen?: () => void;
  }

  const { adapter, orgId, attrs, row, size, editable, onAction, onOpen }: Props = $props();

  setExternalReferenceAdapter(untrack(() => adapter));
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => ({ orgId, row })),
  );
</script>

<ReferenceChip {attrs} {size} {editable} {onAction} {onOpen} />
