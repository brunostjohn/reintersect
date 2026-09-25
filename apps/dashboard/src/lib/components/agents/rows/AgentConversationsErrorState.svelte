<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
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
    <p class="font-medium">{m.agents_list_error_title()}</p>
    <p class="text-sm text-balance text-muted-foreground">
      {m.agents_list_error_body()}
    </p>
  </div>

  <Button variant="outline" size="sm" onclick={onRetry}>{m.common_actions_try_again()}</Button>
</div>
