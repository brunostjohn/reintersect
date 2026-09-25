<script lang="ts">
  import Bot from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { testIdProps } from "$lib/utils";
</script>

<div
  class="flex flex-col items-center gap-3 py-16 text-center"
  {...testIdProps("agentConversationsEmptyState")}
>
  <span class="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
    <Bot class="size-6" />
  </span>
  <div class="space-y-1">
    <p class="font-medium">{m.agents_list_empty_title()}</p>
    <p class="text-sm text-balance text-muted-foreground">
      {m.agents_list_empty_body()}
    </p>
  </div>
  <Button href={resolve("/agents")} variant="outline" size="sm">
    {m.common_labels_new_conversation()}
  </Button>
</div>
