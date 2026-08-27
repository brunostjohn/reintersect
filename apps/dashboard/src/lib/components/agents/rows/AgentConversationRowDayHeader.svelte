<script lang="ts">
  import { cn } from "@reintersect/ui";

  interface Props {
    label: string;
    hasPreviousConversation: boolean;
  }

  const { label, hasPreviousConversation }: Props = $props();
</script>

<div
  class={cn(
    "flex items-center border-b bg-muted/30 px-4 py-2",
    hasPreviousConversation && "border-t",
  )}
>
  <p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
    {label}
  </p>
</div>
