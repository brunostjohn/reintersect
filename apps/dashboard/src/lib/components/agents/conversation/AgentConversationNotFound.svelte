<script lang="ts">
  import MessageCircleOff from "@lucide/svelte/icons/message-circle-off";
  import { m } from "@reintersect/copy/messages";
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
    <p class="font-medium">{m.agents_conversation_not_found_title()}</p>
    <p class="text-sm text-balance text-muted-foreground">
      {m.agents_conversation_not_found_body()}
    </p>
  </div>
  <Button href={resolve("/agents")} variant="outline" size="sm"
    >{m.agents_conversation_not_found_back({ nounPlural: agentNoun.lowerPlural })}</Button
  >
</div>
