<script module lang="ts">
  const SHIMMER_PERIOD_MS = 2000;

  const SHIMMER_TRAVEL_PX = 520;
</script>

<script lang="ts">
  interface Props {
    text: string;
    elapsedMs: number;
    class?: string;
  }

  const { text, elapsedMs, class: className }: Props = $props();

  const offset = $derived(
    ((Math.max(0, elapsedMs) % SHIMMER_PERIOD_MS) / SHIMMER_PERIOD_MS) * SHIMMER_TRAVEL_PX,
  );
</script>

<span
  class={["shimmer", className]}
  style:animation="none"
  style:background-position-x="{offset}px"
  data-replica-shimmer=""
  >{text}</span
>
