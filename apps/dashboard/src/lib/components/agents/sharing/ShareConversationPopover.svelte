<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import Globe from "@lucide/svelte/icons/globe";
  import Share from "@lucide/svelte/icons/share";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Popover } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import AvatarStack from "$lib/components/agents/rows/AvatarStack.svelte";
  import {
    conversationHasShares,
    conversationSharedWithCount,
    conversationShareEntries,
  } from "$lib/components/agents/rows/shareEntries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import { usePublicLink } from "$lib/components/publicLinks/usePublicLink.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";
  import ShareConversationDialog from "./ShareConversationDialog.svelte";
  import SharedAccessMenu from "./SharedAccessMenu.svelte";
  import { useConversationShares } from "./useConversationShares.svelte";

  interface Props {
    conversationId: string;
    onLeft?: () => void;
  }

  const { conversationId, onLeft }: Props = $props();

  const uid = $props.id();
  const auth = useAuthContext();
  const convo = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const isOwner = $derived(convo.current?.memberId === auth.memberId);
  const hasShares = $derived(convo.current !== undefined && conversationHasShares(convo.current));
  const entries = $derived(
    convo.current && hasShares
      ? conversationShareEntries(convo.current).filter(
          (entry) => entry.kind === "circle" || entry.id !== convo.current?.memberId,
        )
      : [],
  );
  const shares = useConversationShares(() => ({ conversationId, onLeft }));
  let open = $state(false);
  let addOpen = $state(false);
  let publicOpen = $state(false);

  const publicSource = $derived<PublicLinkSource | undefined>(
    convo.current && {
      kind: "agentChat",
      conversationId,
      ownerMemberId: convo.current.memberId,
      eventCount: conversationTurnState(convo.current).eventCount,
    },
  );
  const publicLink = usePublicLink(() => publicSource);
  const isPublic = $derived(publicLink.link !== undefined);
  const publicLinkRow = $derived.by(() => {
    if (publicLink.link === undefined && !publicLink.ready) return undefined;

    return {
      on: publicLink.link !== undefined,
      onOpen: publicLink.shareable ? openPublicLink : undefined,
    };
  });

  const addPeople = () => {
    open = false;
    addOpen = true;
  };

  const openPublicLink = () => {
    open = false;
    publicOpen = true;
  };
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        aria-label={m.common_actions_share_conversation()}
        aria-describedby={isPublic ? `${uid}-public` : undefined}
        class={cn(
          "h-8 gap-1.5 rounded-md px-2.5 text-sm",
          hasShares || isPublic
            ? "bg-muted/50 text-foreground hover:bg-muted/70 hover:text-foreground"
            : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
        )}
      >
        {#if isPublic}
          <Globe />
          <span id={`${uid}-public`} class="sr-only">{m.public_links_chat_pill_public()}</span>
        {/if}
        {#if entries.length > 0 && convo.current}
          <AvatarStack
            {entries}
            sharedWithCount={conversationSharedWithCount(convo.current)}
            surface="pill"
          />
        {:else if !isPublic}
          <Share />
        {/if}
        {m.common_actions_share()}
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content
    align="end"
    sideOffset={6}
    class="w-[264px] rounded-xl border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    {...testIdProps("shareConversationPopoverContent")}
  >
    <h2 class="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
      {m.agents_share_in_this_conversation()}
    </h2>
    {#if convo.current}
      <SharedAccessMenu
        conversation={convo.current}
        {isOwner}
        {shares}
        onAddPeople={addPeople}
        publicLink={publicLinkRow}
      />
    {/if}
  </Popover.Content>
</Popover.Root>

<ShareConversationDialog {conversationId} bind:open={addOpen} />

{#if publicSource && publicLink.visible}
  <PublicLinkDialog bind:open={publicOpen} source={publicSource} entry="chat_share" />
{/if}
