<script lang="ts">
  import { setIdleContext, useIsIdle } from "./idle.svelte";

  setIdleContext();
  const idle = useIsIdle(1000);

  export const isIdle = () => idle.current;
</script>
