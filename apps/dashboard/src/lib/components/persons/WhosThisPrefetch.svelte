<script lang="ts">
  import type { WhosThisScope } from "./types";
  import { useWhosThisCandidates } from "./whosThisCandidates.svelte";

  interface Props {
    audience: WhosThisScope;
  }

  const { audience }: Props = $props();

  useWhosThisCandidates(() => audience);
</script>
