<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";

  interface Props {
    class?: string;
    size?: "sm" | "md" | "lg";
  }

  let { class: className, size = "md" }: Props = $props();

  const sizeClasses = {
    sm: "size-4",
    md: "size-5",
    lg: "size-6",
  };
</script>

<div
  class={cn(
		"border-primary animate-spin rounded-full border-2 border-t-transparent",
		sizeClasses[size],
		className
	)}
>
  <span class="sr-only">{m.common_status_loading()}</span>
</div>
