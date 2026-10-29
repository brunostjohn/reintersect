<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type { JSONContent } from "@tiptap/core";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import LinkIcon from "@lucide/svelte/icons/link";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath, getConversationPermalink } from "@reintersect/effect/schema";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import ConversationShareMenuItem from "$lib/components/publicLinks/ConversationShareMenuItem.svelte";
  import { startStoryAudience } from "$lib/components/stories/pane/startStory";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import CopyTextMenuItem from "$lib/components/teams/CopyTextMenuItem.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions, usePostNotificationPreference } from "$lib/hooks";
  import { getConversationShareData } from "$lib/sharing";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    onSharePublicly: (source: PublicLinkSource) => void;
  }

  const { post, teamSlug, onSharePublicly }: Props = $props();

  const orgPermissions = useOrgPermissions();
  const notifications = usePostNotificationPreference(() => ({
    postId: post.id,
    subscriber: post.subscribers ?? null,
  }));
  const engage = useZeroMutation(() => ({
    mutator: mutators.appConversation.engage,
    key: (args) => args.postId,
  }));
  const connectPeer = useZeroQuery(() => queries.connect.forCircle({ teamId: post.teamId }));
  const createStory = useZeroMutation(() => ({
    mutator: mutators.stories.create,
    settlement: "authoritative",
    errorMessage: m.stories_create_failed(),
    onSuccess: ({ storyId }) => goto(storyPath(storyId)),
  }));

  const title = $derived(conversationTitleLabel(post, ""));
  const canInvite = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const connectionUnknown = $derived(connectPeer.details?.type === "error");
  const invitePath = $derived(
    `${resolve("/settings/workspace/invites")}?invite=true&landing=${encodeURIComponent(
      conversationPath({ postId: post.id, teamSlug }),
    )}&circle=${encodeURIComponent(post.teamId)}`,
  );

  const engageAppConversation = () => {
    if (!isUnpromotedAppConversation(post)) return;

    void engage.mutate({ postId: post.id, signal: "copy_link" });
  };

  const startStory = () => {
    const { details } = connectPeer;

    if (post.team === undefined) return;
    if (details?.type === "error") {
      toast.error(m.stories_create_failed());
      details.retry();
      return;
    }

    void createStory.mutate({
      storyId: createId(),
      createdAt: Date.now(),
      audience: startStoryAudience({ team: post.team, peerStatus: connectPeer.current?.status }),
      from: { id: createId(), kind: "conversation", targetId: post.id },
    });
  };

  const copyLink = () => {
    const link = getConversationPermalink({
      origin: window.location.origin,
      postId: post.id,
      teamSlug,
    });

    void navigator.clipboard
      .writeText(link)
      .then(engageAppConversation, () => toast.error(m.common_feedback_couldnt_copy_link()));
  };
</script>

{#if !post.fromChat}
  <CopyTextMenuItem content={post.content as JSONContent} source="post" />
{/if}
<DropdownContextMenu.Item closeOnSelect onSelect={copyLink}>
  <LinkIcon class="mr-2 size-4" />
  {m.common_actions_copy_link()}
</DropdownContextMenu.Item>
<SharePermalinkMenuItem
  label={m.common_actions_share_conversation()}
  onShared={engageAppConversation}
  getShareData={() =>
    getConversationShareData({
      origin: window.location.origin,
      postId: post.id,
      teamSlug,
      title,
    })}
/>
<ConversationShareMenuItem postId={post.id} teamId={post.teamId} onShare={onSharePublicly} />
{#if canInvite}
  <DropdownContextMenu.Item
    closeOnSelect
    deferSelectUntilClosed
    onSelect={() => void goto(invitePath)}
  >
    <UserPlus class="mr-2 size-4" />
    {m.common_labels_invite_people()}
    <ChevronRight class="ml-auto size-4" aria-hidden="true" />
  </DropdownContextMenu.Item>
{/if}
<DropdownContextMenu.Item
  closeOnSelect
  disabled={post.team === undefined ||
    !(connectPeer.complete || connectionUnknown) ||
    createStory.isPending}
  onSelect={startStory}
  data-start-story=""
>
  <BookOpenText class="mr-2 size-4" />
  {m.stories_start()}
</DropdownContextMenu.Item>

<DropdownContextMenu.Separator />

<DropdownContextMenu.Item
  closeOnSelect
  disabled={!notifications.isReady || notifications.isPending}
  onSelect={notifications.toggle}
>
  {#if notifications.isReceivingNotifications}
    <BellOff class="mr-2 size-4" />
    {m.circles_post_notifications_turn_off()}
  {:else}
    <Bell class="mr-2 size-4" />
    {m.circles_post_notifications_follow()}
  {/if}
</DropdownContextMenu.Item>
