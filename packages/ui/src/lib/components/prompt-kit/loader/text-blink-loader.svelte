<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";

  interface Props {
    text?: string;
    class?: string;
    size?: "sm" | "md" | "lg";
  }

  let { text = m.common_status_thinking(), class: className, size = "md" }: Props = $props();

  const textSizes = {
    sm: "text-xs",
    md: "text-sm",
    lg: "text-base",
  };
</script>

<div
  class={cn(
		"animate-[text-blink_2s_ease-in-out_infinite] font-medium",
		textSizes[size],
		className
	)}
>
  {text}
</div>
