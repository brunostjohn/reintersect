<script lang="ts">
  import type { ModelShareReserve } from "@reintersect/effect/schema";
  import { untrack } from "svelte";
  import ReserveControl from "./ReserveControl.svelte";

  interface Props {
    initial: ModelShareReserve;
  }

  const { initial }: Props = $props();

  let value = $state(untrack(() => initial));
</script>

<ReserveControl {value} onChange={(next) => (value = next)} />
