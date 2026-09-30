<script lang="ts">
  import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    kind: ProvenanceMessageSourceKind;
    ref: string;
  }

  const { kind, ref }: Props = $props();

  usePrefetch(() => ({ queries: queries.citations.citedSource({ kind, ref }), ttl: "30s" }));
</script>
