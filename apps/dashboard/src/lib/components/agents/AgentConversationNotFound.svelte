<script lang="ts">
  import MessageCircleOff from "@lucide/svelte/icons/message-circle-off";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  const agentNoun = useAgentNoun();
</script>

<div
  class="flex flex-col items-center gap-3 py-16 text-center"
  {...testIdProps("agentConversationNotFound")}
>
  <span class="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
    <MessageCircleOff class="size-6" />
  </span>
  <div class="space-y-1">
    <p class="font-medium">Conversation not found</p>
    <p class="text-sm text-balance text-muted-foreground">
      It may have been deleted, or the link may be wrong.
    </p>
  </div>
  <Button href={resolve("/agents")} variant="outline" size="sm"
    >Back to {agentNoun.lowerPlural}</Button
  >
</div>
