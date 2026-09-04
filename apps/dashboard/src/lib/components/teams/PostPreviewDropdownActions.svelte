<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CirclePost } from "$lib/components/teams/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Bot from "@lucide/svelte/icons/bot";
  import Check from "@lucide/svelte/icons/check";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Share2 from "@lucide/svelte/icons/share-2";
  import Trash from "@lucide/svelte/icons/trash";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { conversationPath, getConversationPermalink } from "@reintersect/effect/schema";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import { useDecisionState } from "$lib/components/teams/postView/useDecisionState.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import {
    useFeatureFlag,
    useOrgPermissions,
    usePostNotificationPreference,
    usePostReadState,
    useStartPostDecision,
  } from "$lib/hooks";
  import { getConversationShareData } from "$lib/sharing";

  interface Props {
    currentActivityId: string | null;
    hasAmbientActivity?: boolean;
    post: CirclePost;
    teamSlug: string;
    onDelete: () => void;
    onUpdateDecision: () => void;
    onExecute?: () => void;
    onEdit?: () => void;
    onMarkRead?: () => void;
  }

  const {
    currentActivityId,
    hasAmbientActivity = false,
    post,
    teamSlug,
    onDelete,
    onUpdateDecision,
    onExecute,
    onEdit,
    onMarkRead = () => {},
  }: Props = $props();

  const auth = useAuthContext();
  const orgPermissions = useOrgPermissions();
  const startDecision = useStartPostDecision();
  const decisionsFeatureFlag = useFeatureFlag(
    () => "decisions",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const isAuthor = $derived(post.author?.user?.id === auth.userId);
  const canInviteHere = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const invitePath = $derived(
    `${resolve("/settings/workspace/invites")}?invite=true&landing=${encodeURIComponent(
      conversationPath({ postId: post.id, teamSlug }),
    )}&circle=${encodeURIComponent(post.teamId)}`,
  );

  const notificationPreference = usePostNotificationPreference(() => ({
    postId: post.id,
    subscriber: post.subscribers ?? null,
  }));
  const readState = usePostReadState(() => ({
    currentActivityId,
    isUnread: hasAmbientActivity || post.subscribers?.hasUnreadActivity === true,
    onMarkRead,
    postId: post.id,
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
      onUpdateDecision();
      return;
    }
    void startDecision({
      postId: post.id,
      teamId: post.teamId,
      source: "post_dropdown",
      isUpdate: false,
      mode: "resolve",
    });
  };

  const executeIntent = useExecuteIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    source: "dropdown",
    onOpenDialog: () => onExecute?.(),
  }));
  const EXECUTE_REASON_ID = $derived(`execute-blocked-${post.id}`);
  let altHeld = $state(false);
  const rememberAlt = (event: PointerEvent | KeyboardEvent) => {
    altHeld = event.altKey;
  };
</script>

<svelte:window
  onpointerdowncapture={rememberAlt}
  onkeydowncapture={rememberAlt}
  onkeyupcapture={rememberAlt}
/>

<DropdownContextMenu.Content onCloseAutoFocus={(e) => e.preventDefault()}>
  <RichContentContextMenuItems />

  {#if isAuthor && onEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      Edit
    </DropdownContextMenu.Item>
  {/if}

  {#if decisionsFeatureFlag.flagValue || (executeIntent.enabled && onExecute)}
    <DropdownContextMenu.Separator />
    {#if decisionsFeatureFlag.flagValue}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={decisionState.pending}
        onSelect={handleDecideSelect}
      >
        <Gavel class="mr-2 size-4" />
        {decisionState.decided ? "Update decision" : "Resolve conversation"}
      </DropdownContextMenu.Item>
    {/if}
    {#if executeIntent.enabled && onExecute}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={executeIntent.blockedReason !== undefined || executeIntent.pending}
        describedBy={executeIntent.blockedReason === undefined ? undefined : EXECUTE_REASON_ID}
        class={executeIntent.blockedReason === undefined
          ? undefined
          : "flex-col items-start gap-0.5 whitespace-normal"}
        textValue={executeIntent.label}
        onSelect={() => void executeIntent.request({ skipDialog: altHeld })}
      >
        <span class="flex items-center">
          <Bot class="mr-2 size-4" />
          {executeIntent.label}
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
          getConversationShareData({
            origin: window.location.origin,
            postId: post.id,
            teamSlug,
            title: conversationTitle,
          })}
      />
      {#if canInviteHere}
        <DropdownContextMenu.Item closeOnSelect onSelect={() => void goto(invitePath)}>
          <UserPlus class="mr-2 size-4" />
          Invite people…
        </DropdownContextMenu.Item>
        <DropdownContextMenu.Group>
          <DropdownContextMenu.GroupHeading
            >Links don't grant access</DropdownContextMenu.GroupHeading
          >
        </DropdownContextMenu.Group>
      {/if}
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>

  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!readState.canToggle}
    onSelect={readState.toggle}
  >
    {#if readState.isUnread}
      <Check class="mr-2 size-4" />
      Mark as read
    {:else}
      <CircleDot class="mr-2 size-4" />
      Mark as unread
    {/if}
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!notificationPreference.isReady || notificationPreference.isPending}
    onSelect={notificationPreference.toggle}
  >
    {#if notificationPreference.isReceivingNotifications}
      <BellOff class="mr-2 size-4" />
      Turn off notifications for this conversation
    {:else}
      <Bell class="mr-2 size-4" />
      Follow conversation
    {/if}
  </DropdownContextMenu.Item>

  {#if isAuthor}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      Delete conversation
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
