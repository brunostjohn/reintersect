<script lang="ts">
  import type { ExecuteRun } from "./types";

  interface Props {
    run: ExecuteRun;
  }

  const { run }: Props = $props();
</script>

<div data-testid="stubRunCard">{run.id}</div>
