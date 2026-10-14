<script lang="ts">
  import { Button } from "@reintersect/ui";

  interface Props {
    title: string;
    body?: string;
    action?: string;
    onaction?: () => void;
  }

  const { title, body, action, onaction }: Props = $props();
</script>

<div class="rounded-xl border border-dashed border-muted-foreground/30 px-4 py-8 text-center">
  <p class="text-sm font-medium">{title}</p>
  {#if body}
    <p class="mx-auto mt-1 max-w-sm text-pretty text-[13px] text-muted-foreground">{body}</p>
  {/if}
  {#if action && onaction}
    <Button variant="outline" size="sm" class="mt-3 h-8 text-[13px]" onclick={onaction}>
      {action}
    </Button>
  {/if}
</div>
