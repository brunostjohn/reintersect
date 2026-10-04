<script lang="ts">
  import type { CitationDataAdapter } from "./types";
  import { untrack } from "svelte";
  import { useCitationSource } from "./useCitationSource.svelte";

  interface Props {
    data: CitationDataAdapter;
  }

  const { data }: Props = $props();

  const citation = useCitationSource(
    untrack(() => data),
    () => ({ kind: "reply", ref: "reply-1" }),
  );
  export const current = () => citation.current;
</script>
