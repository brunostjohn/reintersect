<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "#lib/utils.js";
  import { useStepperSeparator } from "./stepper-state.svelte.js";

  let { class: className, children, ...rest }: HTMLAttributes<HTMLDivElement> = $props();

  const separatorState = useStepperSeparator();
</script>
<div
  data-slot="stepper-separator"
  class={cn(
		'bg-muted data-[state=completed]:bg-primary absolute shrink-0 transition-colors',
		'group-data-[orientation=horizontal]/stepper-nav:left-1/2 group-data-[orientation=horizontal]/stepper-nav:top-[13px] group-data-[orientation=horizontal]/stepper-nav:h-0.5 group-data-[orientation=horizontal]/stepper-nav:w-full',
		'group-data-[orientation=vertical]/stepper-nav:top-[28px] group-data-[orientation=vertical]/stepper-nav:left-[13px] group-data-[orientation=vertical]/stepper-nav:h-full group-data-[orientation=vertical]/stepper-nav:w-0.5',
		{
			hidden: separatorState.itemState.isLast
		},
		className
	)}
  {...separatorState.props}
  {...rest}
>
  {@render children?.()}
</div>
