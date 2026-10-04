<script lang="ts">
  import type { ConnectorRecordFixture, ReferenceMemberFixture } from "./connectorRecordFixtures";
  import type { ExternalReferenceAdapter } from "./types";
  import { untrack } from "svelte";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceFixtureData } from "./connectorRecordFixtures";
  import { setReferenceDataAdapter } from "./dataAdapter";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";

  interface Props {
    adapter?: ExternalReferenceAdapter;
    orgId: string;
    row?: ConnectorRecordFixture;
    members?: readonly ReferenceMemberFixture[];
    complete?: boolean;
    interactive?: boolean;
    editable?: boolean;
    label?: string;
    provider?: "github" | "granola" | "linear";
    identifier?: string;
    url?: string;
    title?: string | null;
  }

  const {
    adapter,
    orgId,
    row,
    members,
    complete = true,
    interactive = false,
    editable = false,
    label,
    provider = "linear",
    identifier = "REI-123",
    url = "https://linear.app/example/issue/REI-123",
    title = "Demo issue",
  }: Props = $props();

  const provided = untrack(() => adapter);
  if (provided) setExternalReferenceAdapter(provided);
  setMentionAdapter({ search: () => Promise.resolve([]) });
  let enabled = $state(untrack(() => interactive));
  let currentRow = $state(untrack(() => row));
  let currentComplete = $state(untrack(() => complete));
  setRichContentInteractive(() => enabled);
  setReferenceDataAdapter(
    referenceFixtureData(() => ({ orgId, row: currentRow, members, complete: currentComplete })),
  );

  export const activate = () => {
    enabled = true;
  };

  export const deliver = (next: ConnectorRecordFixture | undefined) => {
    currentRow = next;
    currentComplete = true;
  };
</script>

<ExternalReferenceNode {provider} {identifier} {url} {title} {editable} {label} />
