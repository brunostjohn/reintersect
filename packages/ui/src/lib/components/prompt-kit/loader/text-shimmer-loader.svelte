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
		"bg-[linear-gradient(to_right,hsl(var(--muted-foreground))_40%,hsl(var(--foreground))_60%,hsl(var(--muted-foreground))_80%)]",
		"bg-[length:200%_auto] bg-clip-text font-medium text-transparent",
		"animate-[shimmer_4s_infinite_linear]",
		textSizes[size],
		className
	)}
>
  {text}
</div>
