<script lang="ts">
  import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "./types";
  import { untrack } from "svelte";

  interface Props {
    prefetch: NonNullable<CitationDataAdapter["useCitationSourcePrefetch"]>;
    kind: ProvenanceMessageSourceKind;
    ref: string;
  }

  const { prefetch, kind, ref }: Props = $props();

  untrack(() => prefetch)(() => ({ kind, ref }));
</script>
