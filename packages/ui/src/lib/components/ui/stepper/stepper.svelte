<script lang="ts">
  import type { StepperRootProps } from "./types";
  import { box } from "svelte-toolbelt";
  import { useStepperRoot } from "./stepper-state.svelte.js";

  let { step = $bindable(1), children }: StepperRootProps = $props();

  useStepperRoot({
    step: box.with(
      () => step,
      (v) => (step = v),
    ),
  });
</script>

{@render children?.()}
