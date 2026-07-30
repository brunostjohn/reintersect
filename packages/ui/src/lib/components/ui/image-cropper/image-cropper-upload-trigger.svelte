<script lang="ts">
  import type { WithElementRef } from "bits-ui";
  import type { HTMLLabelAttributes } from "svelte/elements";
  import { useImageCropperTrigger } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    children,
    class: className,
    onkeydown,
    ...restProps
  }: WithElementRef<HTMLLabelAttributes> = $props();

  const triggerState = useImageCropperTrigger();

  const handleKeydown: NonNullable<HTMLLabelAttributes["onkeydown"]> = (event) => {
    onkeydown?.(event);
    if (event.defaultPrevented || (event.key !== "Enter" && event.key !== " ")) return;

    event.preventDefault();
    event.currentTarget.click();
  };
</script>

<label
  {...restProps}
  bind:this={ref}
  for={triggerState.rootState.id}
  class={cn("hover:cursor-pointer", className)}
  onkeydown={handleKeydown}
>
  {@render children?.()}
</label>
