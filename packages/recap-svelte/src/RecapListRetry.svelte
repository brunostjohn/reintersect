<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    message: string;
    onRetry: () => void;
    class?: string;
  }

  const { message, onRetry, class: className }: Props = $props();
</script>

<div
  class={cn("flex flex-wrap items-center gap-3 px-2 py-2 text-[13px] text-muted-foreground", className)}
  role="alert"
>
  {message}
  <Button variant="outline" size="sm" class="h-7" onclick={onRetry}>
    {m.common_actions_try_again()}
  </Button>
</div>
