<script lang="ts">
  import { Button, cn } from "@reintersect/ui";

  interface Props {
    title: string;
    body?: string;
    action?: string;
    href?: string;
    tone?: "neutral" | "error";
    class?: string;
    onaction?: () => void;
  }

  const {
    title,
    body,
    action,
    href,
    tone = "neutral",
    class: className,
    onaction,
  }: Props = $props();
</script>

<div
  class={cn("flex flex-col items-center gap-1 px-6 py-16 text-center", className)}
  role={tone === "error" ? "alert" : undefined}
>
  <p class="text-sm font-medium text-foreground">{title}</p>
  {#if body}
    <p class="max-w-[36ch] text-[13px] leading-5 text-balance text-muted-foreground">{body}</p>
  {/if}
  {#if action}
    <Button {href} variant="outline" size="sm" class="mt-3 h-8 text-[13px]" onclick={onaction}>
      {action}
    </Button>
  {/if}
</div>
