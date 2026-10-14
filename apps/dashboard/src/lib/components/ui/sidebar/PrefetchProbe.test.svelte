<script lang="ts">
  import type { CircleSignal } from "$lib/components/circlesAll/circleSignals";

  interface Props {
    signals?: ReadonlyArray<CircleSignal>;
  }

  const { signals }: Props = $props();
</script>

<span data-testid="prefetch-probe" data-signals={signals?.length}></span>
