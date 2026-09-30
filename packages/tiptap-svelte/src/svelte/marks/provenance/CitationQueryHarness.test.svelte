<script lang="ts">
  import { useCitationSource } from "./useCitationSource.svelte";

  const citation = useCitationSource(() => ({ kind: "reply", ref: "reply-1" }));
  export const current = () => citation.current;
</script>
