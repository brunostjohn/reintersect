<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { FiledReply } from "$lib/components/teams/postView/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import { getReplyPermalink } from "@reintersect/effect/schema";
  import { DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import IntegrationMessageActionItems from "$lib/components/editor/integrations/IntegrationMessageActionItems.svelte";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import CopyTextMenuItem from "$lib/components/teams/CopyTextMenuItem.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { usePostExecuteState } from "$lib/components/teams/postView/postExecuteState.svelte";
  import { replyPermissions } from "$lib/components/teams/postView/replyPermissions";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import TextAnchorMenuItems from "$lib/components/textReactions/TextAnchorMenuItems.svelte";
  import { useCirclePermissions, useThreadNotificationMute } from "$lib/hooks";
  import { getReplyShareData } from "$lib/sharing";

  const phone = new IsPhone();

  interface Props {
    reply: FiledReply;
    isSubReply?: boolean;
    teamSlug: string;
    onDelete: () => void;
    onEdit: () => void;
    onReplySelect?: () => void;
  }

  const { reply, isSubReply = false, teamSlug, onDelete, onEdit, onReplySelect }: Props = $props();

  const auth = useAuthContext();
  const circlePermissions = useCirclePermissions(() => ({ slug: teamSlug }));
  const decisions = usePostDecisionState();
  const execute = usePostExecuteState();
  const circleConnection = useCircleConnection(() => execute.teamId);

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

  const writable = $derived(circleConnection.writable);
  const permissions = $derived(
    replyPermissions({
      reply,
      memberId: auth.memberId,
      isCircleAdmin: circlePermissions.hasRole(["owner", "admin"]),
    }),
  );
  const canEdit = $derived(writable && permissions.canEdit);
  const canDelete = $derived(writable && permissions.canDelete);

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

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.circles_reply_actions_label()}
  onCloseAutoFocus={(event) => { if (!phone.current) event.preventDefault(); }}
>
  <RichContentContextMenuItems />
  <TextAnchorMenuItems />

  {#if canEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      {m.circles_reply_edit()}
    </DropdownContextMenu.Item>
  {/if}

  {#if onReplySelect && writable}
    <DropdownContextMenu.Item onlyContextMenu closeOnSelect onSelect={onReplySelect}>
      <ReplyIcon class="mr-2 size-4" />
      {isSubReply ? m.circles_reply_to_this_thread() : m.common_actions_reply()}
    </DropdownContextMenu.Item>
  {/if}

  <CopyTextMenuItem content={reply.content as JSONContent} source="reply" />
  <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    {m.common_actions_copy_link()}
  </DropdownContextMenu.Item>
  <SharePermalinkMenuItem
    label={m.circles_reply_share()}
    getShareData={() =>
      getReplyShareData({
        origin: window.location.origin,
        parentReplyId: isSubReply ? reply.repliesToId : undefined,
        postId: reply.postId,
        replyId: reply.id,
        teamSlug,
      })}
  />

  {#if decisions.enabled || executeIntent.enabled}
    <DropdownContextMenu.Separator />
    {#if decisions.enabled}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={decisions.loading || decisions.pending}
        onSelect={() =>
          void decisions.resolve({ mode: "reply_and_resolve", replyId: reply.id }, "reply_menu")}
      >
        <Gavel class="mr-2 size-4" />
        {decisions.decided ? m.circles_reply_update_decision() : m.circles_reply_resolve()}
      </DropdownContextMenu.Item>
    {/if}
    {#if executeIntent.enabled}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={executeIntent.blockedReason !== undefined || executeIntent.pending}
        describedBy={executeIntent.blockedReason === undefined ? undefined : EXECUTE_REASON_ID}
        textValue={m.circles_reply_execute()}
        class={executeIntent.blockedReason === undefined
          ? undefined
          : "flex-col items-start gap-0.5 whitespace-normal"}
        onSelect={() => void executeIntent.request({ skipDialog: altHeld, focusReplyId: reply.id })}
      >
        <span class="flex items-center">
          <Bot class="mr-2 size-4" />
          {m.circles_reply_execute()}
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
  <IntegrationMessageActionItems
    messageId={reply.id}
    postId={reply.postId}
    {teamSlug}
    replyParentId={reply.repliesToId ?? reply.id}
    {writable}
  />

  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!notificationMute.isReady || notificationMute.isPending}
    onSelect={notificationMute.toggle}
  >
    {#if notificationMute.isMuted}
      <Bell class="mr-2 size-4" />
      {m.common_actions_unmute_notifications()}
    {:else}
      <BellOff class="mr-2 size-4" />
      {m.common_actions_mute_notifications()}
    {/if}
  </DropdownContextMenu.Item>

  {#if canDelete}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      {m.circles_reply_delete()}
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
