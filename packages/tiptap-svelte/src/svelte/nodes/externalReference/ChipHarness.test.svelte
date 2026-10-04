<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorRecordFixture } from "./connectorRecordFixtures";
  import type { ExternalReferenceAdapter, ReferenceEditAction } from "./types";
  import { untrack } from "svelte";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceFixtureData } from "./connectorRecordFixtures";
  import { setReferenceDataAdapter } from "./dataAdapter";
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
  setMentionAdapter({ search: () => Promise.resolve([]) });
  setReferenceDataAdapter(referenceFixtureData(() => ({ orgId, row })));
</script>

<ReferenceChip {attrs} {size} {editable} {onAction} {onOpen} />
