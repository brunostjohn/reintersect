<script lang="ts">
  import { cn } from "#lib/utils.js";
  import type { ImageProps } from "#lib/components/ai-elements/image/types.js";

  let {
    ref = $bindable(null),
    base64,
    uint8Array,
    mediaType,
    alt = "",
    class: className,
    ...rest
  }: ImageProps = $props();
</script>

<img
  bind:this={ref}
  alt={alt ?? ""}
  class={cn("h-auto max-w-full overflow-hidden rounded-md", className)}
  src={`data:${mediaType};base64,${base64}`}
  {...rest}
>
