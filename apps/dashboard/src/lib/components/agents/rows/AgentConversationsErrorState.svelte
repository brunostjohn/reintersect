<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { Button } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();
</script>

<div
  class="flex flex-col items-center gap-3 py-16 text-center"
  {...testIdProps("agentConversationsErrorState")}
>
  <span class="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
    <CircleAlert class="size-6" />
  </span>

  <div class="space-y-1">
    <p class="font-medium">Couldn't load conversations</p>
    <p class="text-sm text-balance text-muted-foreground">
      Something went wrong while loading your conversations.
    </p>
  </div>

  <Button variant="outline" size="sm" onclick={onRetry}>Try again</Button>
</div>
