<script lang="ts">
  import type { StepperItemProps } from "./types";
  import { cn } from "#lib/utils.js";
  import { useStepperItem } from "./stepper-state.svelte.js";

  const uid = $props.id();

  let { id = uid, class: className, children, ...rest }: StepperItemProps = $props();

  // svelte-ignore state_referenced_locally -- this prop identifies the step at initialization
  const stepperItemState = useStepperItem({ id });
</script>
<div
  data-slot="stepper-item"
  class={cn(
		'group/stepper-item relative flex flex-1',
		className
	)}
  {...stepperItemState.props}
  {...rest}
>
  {@render children?.()}
</div>
