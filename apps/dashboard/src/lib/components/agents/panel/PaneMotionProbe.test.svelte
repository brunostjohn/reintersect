<script lang="ts">
  import { useListSettling } from "@reintersect/zero-virtual-list";

  const settling = useListSettling();
</script>

<output data-testid="settling">{settling === undefined ? "missing" : settling()}</output>
