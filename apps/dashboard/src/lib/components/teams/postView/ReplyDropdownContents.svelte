<script lang="ts">
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import Share2 from "@lucide/svelte/icons/share-2";
  import Trash from "@lucide/svelte/icons/trash";
  import { getReplyPermalink } from "@reintersect/effect/schema";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { usePostExecuteState } from "$lib/components/teams/postView/postExecuteState.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useThreadNotificationMute } from "$lib/hooks";
  import { getReplyShareData } from "$lib/sharing";

  interface Props {
    reply: ConversationEventReply;
    isSubReply?: boolean;
    teamSlug: string;
    onReplySelect: () => void;
    onDelete: () => void;
    onEdit: () => void;
  }

  const { reply, isSubReply = false, teamSlug, onReplySelect, onDelete, onEdit }: Props = $props();

  const auth = useAuthContext();
  const decisions = usePostDecisionState();
  const execute = usePostExecuteState();

  const executeIntent = useExecuteIntent(() => ({
    postId: execute.postId,
    teamId: execute.teamId,
    source: "reply_menu",
    onOpenDialog: () => execute.open({ source: "reply_menu", focusReplyId: reply.id }),
  }));
  const EXECUTE_REASON_ID = $derived(`execute-blocked-${reply.id}`);
  let altHeld = $state(false);
  const rememberAlt = (event: PointerEvent | KeyboardEvent) => {
    altHeld = event.altKey;
  };

  const isAuthor = $derived(reply.author?.user?.id === auth.userId);
  const canDelete = $derived(isAuthor);
  const canEdit = $derived(isAuthor);

  const rootReplyId = $derived(isSubReply && reply.repliesToId ? reply.repliesToId : reply.id);

  const notificationMute = useThreadNotificationMute(() => ({ rootReplyId }));

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      getReplyPermalink({
        origin: window.location.origin,
        parentReplyId: isSubReply ? reply.repliesToId : undefined,
        postId: reply.postId,
        replyId: reply.id,
        teamSlug,
      }),
    );
  };
</script>

<svelte:window
  onpointerdowncapture={rememberAlt}
  onkeydowncapture={rememberAlt}
  onkeyupcapture={rememberAlt}
/>

<DropdownContextMenu.Content onCloseAutoFocus={(e) => e.preventDefault()}>
  <RichContentContextMenuItems />

  {#if canEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      Edit
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item onSelect={onReplySelect} closeOnSelect>
    <ReplyIcon class="mr-2 size-4" />
    Reply{isSubReply ? " to this thread" : ""}
  </DropdownContextMenu.Item>

  {#if decisions.enabled || executeIntent.enabled}
    <DropdownContextMenu.Separator />
    {#if decisions.enabled}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={decisions.pending}
        onSelect={() =>
          void decisions.resolve({ mode: "reply_and_resolve", replyId: reply.id }, "reply_menu")}
      >
        <Gavel class="mr-2 size-4" />
        {decisions.decided ? "Update decision using this reply" : "Resolve using this reply"}
      </DropdownContextMenu.Item>
    {/if}
    {#if executeIntent.enabled}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={executeIntent.blockedReason !== undefined || executeIntent.pending}
        describedBy={executeIntent.blockedReason === undefined ? undefined : EXECUTE_REASON_ID}
        textValue="Execute using this reply"
        class={executeIntent.blockedReason === undefined
          ? undefined
          : "flex-col items-start gap-0.5 whitespace-normal"}
        onSelect={() => void executeIntent.request({ skipDialog: altHeld, focusReplyId: reply.id })}
      >
        <span class="flex items-center">
          <Bot class="mr-2 size-4" />
          Execute using this reply
        </span>
        {#if executeIntent.blockedReason !== undefined}
          <span
            id={EXECUTE_REASON_ID}
            class="max-w-[18rem] pl-6 text-[11px] leading-snug text-muted-foreground"
          >
            {executeIntent.blockedReason}
          </span>
        {/if}
      </DropdownContextMenu.Item>
    {/if}
  {/if}

  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Sub>
    <DropdownContextMenu.SubTrigger>
      <Share2 class="mr-2 size-4" />
      Share…
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent>
      <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
        <LinkIcon class="mr-2 size-4" />
        Copy link
      </DropdownContextMenu.Item>
      <SharePermalinkMenuItem
        label="Share via…"
        getShareData={() =>
          getReplyShareData({
            origin: window.location.origin,
            parentReplyId: isSubReply ? reply.repliesToId : undefined,
            postId: reply.postId,
            replyId: reply.id,
            teamSlug,
          })}
      />
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>

  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!notificationMute.isReady || notificationMute.isPending}
    onSelect={notificationMute.toggle}
  >
    {#if notificationMute.isMuted}
      <Bell class="mr-2 size-4" />
      Unmute notifications
    {:else}
      <BellOff class="mr-2 size-4" />
      Mute notifications
    {/if}
  </DropdownContextMenu.Item>

  {#if canDelete}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      Delete reply
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
