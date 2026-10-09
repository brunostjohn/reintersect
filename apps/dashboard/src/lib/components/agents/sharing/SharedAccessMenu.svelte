<script lang="ts">
  import type { ShareConversation } from "./types";
  import type { ConversationShares } from "./useConversationShares.svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Globe from "@lucide/svelte/icons/globe";
  import UserRoundPlus from "@lucide/svelte/icons/user-round-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import SharedAccessList from "./SharedAccessList.svelte";

  interface Props {
    conversation: ShareConversation;
    isOwner: boolean;
    shares: ConversationShares;
    onAddPeople: () => void;
    publicLink?: { on: boolean; onOpen?: () => void };
  }

  const { conversation, isOwner, shares, onAddPeople, publicLink }: Props = $props();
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
{#if publicLink && (publicLink.on || publicLink.onOpen)}
  <div class="mx-1 my-1.5 h-px bg-card-foreground/10"></div>
  {#if publicLink.onOpen}
    <Button
      variant="ghost"
      class="h-9 w-full justify-start gap-2.5 rounded-lg px-2 text-sm font-normal hover:bg-muted/50"
      onclick={publicLink.onOpen}
      {...testIdProps("sharePublicLinkRow")}
    >
      {@render publicLinkRow(publicLink.on)}
      <ChevronRight class="-mx-1 text-muted-foreground" />
    </Button>
  {:else}
    <div class="flex h-9 items-center gap-2.5 px-2 text-sm" {...testIdProps("sharePublicLinkRow")}>
      {@render publicLinkRow(publicLink.on)}
    </div>
  {/if}
{/if}

{#snippet publicLinkRow(on: boolean)}
  <span class="grid w-6 shrink-0 place-items-center text-muted-foreground"
    ><Globe class="size-4" /></span
  >
  <span class="min-w-0 flex-1 truncate text-left">{m.public_links_chat_row()}</span>
  <span class="shrink-0 text-xs text-muted-foreground">
    {on ? m.public_links_chat_row_on() : m.public_links_chat_row_off()}
  </span>
{/snippet}
