<script lang="ts">
  import type { ShareConversation } from "./types";
  import type { ConversationShares } from "./useConversationShares.svelte";
  import UserRoundPlus from "@lucide/svelte/icons/user-round-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import SharedAccessList from "./SharedAccessList.svelte";

  interface Props {
    conversation: ShareConversation;
    isOwner: boolean;
    shares: ConversationShares;
    onAddPeople: () => void;
  }

  const { conversation, isOwner, shares, onAddPeople }: Props = $props();
</script>

<SharedAccessList
  owner={conversation.member}
  circleGrants={conversation.sharedWithCircles ?? []}
  memberGrants={conversation.sharedWithMembers ?? []}
  {isOwner}
  {shares}
/>
{#if isOwner}
  <div class="mx-1 my-1.5 h-px bg-card-foreground/10"></div>
  <Button
    variant="ghost"
    class="h-9 w-full justify-start gap-2.5 rounded-lg px-2 text-sm font-normal hover:bg-muted/50"
    onclick={onAddPeople}
  >
    <span class="grid w-6 place-items-center text-muted-foreground"
      ><UserRoundPlus class="size-4" /></span
    >
    {m.agents_share_add_people()}
  </Button>
{/if}
