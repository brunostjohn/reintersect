<script lang="ts">
  import type { Snippet } from "svelte";
  import { type ProvenanceSource, provenanceAttrsToHtml } from "@reintersect/tiptap/isomorphic";

  interface Props {
    children: Snippet;
    sources: readonly ProvenanceSource[];
  }

  const { children, sources }: Props = $props();
</script>

<span {...provenanceAttrsToHtml({ sources })}>{@render children()}</span>
