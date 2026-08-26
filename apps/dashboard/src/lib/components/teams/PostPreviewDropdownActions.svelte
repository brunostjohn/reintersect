<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CirclePost } from "$lib/components/teams/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash from "@lucide/svelte/icons/trash";
  import { getConversationPermalink } from "@reintersect/effect/schema";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import { useDecisionState } from "$lib/components/teams/postView/useDecisionState.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useFeatureFlag, usePostNotificationPreference, useStartPostDecision } from "$lib/hooks";
  import { getConversationShareData } from "$lib/sharing";

  interface Props {
    post: CirclePost;
    teamSlug: string;
    onDelete: () => void;
    onDecideAgain: () => void;
    onEdit?: () => void;
  }

  const { post, teamSlug, onDelete, onDecideAgain, onEdit }: Props = $props();

  const auth = useAuthContext();
  const startDecision = useStartPostDecision();
  const decisionsFeatureFlag = useFeatureFlag(
    () => "decisions",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const isAuthor = $derived(post.author?.user?.id === auth.userId);

  const notificationPreference = usePostNotificationPreference(() => ({
    postId: post.id,
    subscriber: post.subscribers ?? null,
  }));

  const conversationTitle = $derived(
    removeMarkdown(contentToPlainText(post.title as unknown as JSONContent, "title")).trim(),
  );

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      getConversationPermalink({
        origin: window.location.origin,
        postId: post.id,
        teamSlug,
      }),
    );
  };

  const decisionState = useDecisionState(() => post);
  const handleDecideSelect = () => {
    if (decisionState.decided) {
      onDecideAgain();
      return;
    }
    void startDecision({ postId: post.id, anchorReplyId: null });
  };
</script>

<DropdownContextMenu.Content onCloseAutoFocus={(e) => e.preventDefault()}>
  <RichContentContextMenuItems />
  {#if isAuthor && onEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      Edit
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    Copy conversation link
  </DropdownContextMenu.Item>
  <SharePermalinkMenuItem
    label="Share conversation"
    getShareData={() =>
      getConversationShareData({
        origin: window.location.origin,
        postId: post.id,
        teamSlug,
        title: conversationTitle,
      })}
  />
  {#if decisionsFeatureFlag.flagValue}
    <DropdownContextMenu.Item
      closeOnSelect
      disabled={decisionState.pending}
      onSelect={handleDecideSelect}
    >
      <Gavel class="mr-2 size-4" />
      {decisionState.decided ? "Resolve again" : "Resolve conversation"}
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!notificationPreference.isReady || notificationPreference.isPending}
    onSelect={notificationPreference.toggle}
  >
    {#if notificationPreference.isReceivingNotifications}
      <BellOff class="mr-2 size-4" />
      Turn off notifications for this post
    {:else}
      <Bell class="mr-2 size-4" />
      Follow post
    {/if}
  </DropdownContextMenu.Item>
  {#if isAuthor}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      Delete post
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
