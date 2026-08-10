<script lang="ts">
  import type { StepperPreviousButtonProps } from "./types";
  import { box, mergeProps } from "svelte-toolbelt";
  import { Button } from "#lib/components/ui/button/index.js";
  import { useStepperStepButton } from "./stepper-state.svelte.js";

  let {
    disabled = false,
    child,
    children,
    variant = "outline",
    size = "default",
    ...rest
  }: StepperPreviousButtonProps = $props();

  const buttonState = useStepperStepButton({
    type: box.with(() => "previous"),
    disabled: box.with(() => disabled),
  });

  const mergedProps = $derived(
    mergeProps(buttonState.props, rest, { variant, size, "data-slot": "stepper-previous" }),
  );
</script>

{#if child}
  {@render child({ props: mergedProps })}
{:else}
  <Button {...mergedProps}> {@render children?.()} </Button>
{/if}
