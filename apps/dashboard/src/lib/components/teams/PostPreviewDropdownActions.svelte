<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CirclePost } from "$lib/components/teams/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Bot from "@lucide/svelte/icons/bot";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Check from "@lucide/svelte/icons/check";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Globe from "@lucide/svelte/icons/globe";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Phone from "@lucide/svelte/icons/phone";
  import Trash from "@lucide/svelte/icons/trash";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath, getConversationPermalink } from "@reintersect/effect/schema";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useCallIntent } from "$lib/components/calls/callIntent.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import IntegrationMessageActionItems from "$lib/components/editor/integrations/IntegrationMessageActionItems.svelte";
  import { usePublicLink } from "$lib/components/publicLinks/usePublicLink.svelte";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import CopyTextMenuItem from "$lib/components/teams/CopyTextMenuItem.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import { postPublicLinkSource } from "$lib/components/teams/postView/PostPublicLink.svelte";
  import { useDecisionState } from "$lib/components/teams/postView/useDecisionState.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import TextAnchorMenuItems from "$lib/components/textReactions/TextAnchorMenuItems.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import {
    useCirclePermissions,
    useFeatureFlag,
    useOrgPermissions,
    usePostNotificationPreference,
    usePostReadState,
    useStartPostDecision,
  } from "$lib/hooks";
  import { isOwnedBy } from "$lib/identity/actorIdentity";
  import { getConversationShareData } from "$lib/sharing";

  const phone = new IsPhone();

  interface Props {
    currentActivityId: string | null;
    hasAmbientActivity?: boolean;
    post: CirclePost;
    teamSlug: string;
    onDelete: () => void;
    onUpdateDecision: () => void;
    onExecute?: () => void;
    onResolve?: () => void;
    onEdit?: () => void;
    onMarkRead?: () => void;
    onScheduleCall?: () => void;
    onSharePublicly?: () => void;
    dropdownAlign?: "start" | "center" | "end";
  }

  const {
    currentActivityId,
    hasAmbientActivity = false,
    post,
    teamSlug,
    onDelete,
    onUpdateDecision,
    onExecute,
    onResolve,
    onEdit,
    onMarkRead = () => {},
    onScheduleCall,
    onSharePublicly,
    dropdownAlign = "start",
  }: Props = $props();

  const auth = useAuthContext();
  const orgPermissions = useOrgPermissions();
  const circlePermissions = useCirclePermissions(() => ({ slug: teamSlug }));
  const circleConnection = useCircleConnection(() => post.teamId);
  const publicLink = usePublicLink(() =>
    onSharePublicly === undefined ? undefined : postPublicLinkSource(post),
  );
  const startDecision = useStartPostDecision();
  const decisionsFeatureFlag = useFeatureFlag(
    () => "decisions",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const isAuthor = $derived(isOwnedBy(post.authorId, auth.memberId));
  const writable = $derived(circleConnection.writable);
  const canEdit = $derived(writable && isAuthor && onEdit !== undefined);
  const deletesOnHost = $derived(circleConnection.followsHost && post.connectReplica !== undefined);
  const canDelete = $derived(
    writable && !deletesOnHost && (isAuthor || circlePermissions.hasRole(["owner", "admin"])),
  );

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

  const conversationTitle = $derived(conversationTitleLabel(post, ""));

  const engage = useZeroMutation(() => ({
    mutator: mutators.appConversation.engage,
    key: (args) => args.postId,
  }));

  const engageAppConversation = () => {
    if (!isUnpromotedAppConversation(post)) return;

    void engage.mutate({ postId: post.id, signal: "copy_link" });
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(
      getConversationPermalink({
        origin: window.location.origin,
        postId: post.id,
        teamSlug,
      }),
    );
    engageAppConversation();
  };

  const decisionState = useDecisionState(() => post);
  const handleDecideSelect = () => {
    if (decisionState.loading || decisionState.pending) return;

    if (decisionState.decided) {
      onUpdateDecision();
      return;
    }
    if (onResolve) {
      onResolve();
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
  const callIntent = useCallIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    teamSlug,
    source: "dropdown",
  }));
  const scheduleCall = $derived(onScheduleCall ?? callIntent.schedule);
  const canActOnConversation = $derived(writable && !isUnpromotedAppConversation(post));
  const canDecide = $derived(
    canActOnConversation && (decisionsFeatureFlag.flagValue || decisionState.decided),
  );
  const canExecute = $derived(
    canActOnConversation && executeIntent.enabled && onExecute !== undefined,
  );
  const canCall = $derived(canActOnConversation && callIntent.enabled);
  const hasConversationActions = $derived(canDecide || canExecute || canCall);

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

<DropdownContextMenu.Content
  {dropdownAlign}
  mobileAccessibleLabel={m.common_a11y_conversation_actions()}
  onCloseAutoFocus={(event) => { if (!phone.current) event.preventDefault(); }}
>
  <RichContentContextMenuItems />
  <TextAnchorMenuItems />

  {#if canEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      {m.common_actions_edit()}
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Separator />
  {/if}

  <CopyTextMenuItem content={post.content as JSONContent} source="post" />
  <DropdownContextMenu.Item closeOnSelect onSelect={() => void handleCopyLink()}>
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
        title: conversationTitle,
      })}
  />
  {#if publicLink.shareable}
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={onSharePublicly}>
      <Globe class="mr-2 size-4" />
      {m.public_links_menu_share()}
    </DropdownContextMenu.Item>
  {/if}
  {#if canInviteHere}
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

  {#if hasConversationActions}
    <DropdownContextMenu.Separator />
    {#if canDecide}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={decisionState.loading || decisionState.pending}
        deferSelectUntilClosed={decisionState.decided || onResolve !== undefined}
        onSelect={handleDecideSelect}
      >
        <Gavel class="mr-2 size-4" />
        {decisionState.decided
          ? m.circles_post_actions_update_decision()
          : m.circles_post_actions_resolve()}
      </DropdownContextMenu.Item>
    {/if}
    {#if canExecute}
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
    {#if canCall}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={!callIntent.ready || callIntent.pending}
        onSelect={() => void callIntent.request({ skipPreview: altHeld })}
      >
        <Phone class="mr-2 size-4" />
        {callIntent.joinTarget ? m.calls_action_join() : m.calls_action_start()}
      </DropdownContextMenu.Item>
      {#if scheduleCall}
        <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={scheduleCall}>
          <CalendarPlus class="mr-2 size-4" />
          {m.calls_action_schedule()}
        </DropdownContextMenu.Item>
      {/if}
    {/if}
  {/if}
  <IntegrationMessageActionItems
    messageId={post.id}
    postId={post.id}
    {teamSlug}
    writable={canActOnConversation}
  />

  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!readState.canToggle}
    onSelect={readState.toggle}
  >
    {#if readState.isUnread}
      <Check class="mr-2 size-4" />
      {m.common_actions_mark_as_read()}
    {:else}
      <CircleDot class="mr-2 size-4" />
      {m.common_actions_mark_as_unread()}
    {/if}
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    closeOnSelect
    disabled={!notificationPreference.isReady || notificationPreference.isPending}
    onSelect={notificationPreference.toggle}
  >
    {#if notificationPreference.isReceivingNotifications}
      <BellOff class="mr-2 size-4" />
      {m.circles_post_notifications_turn_off()}
    {:else}
      <Bell class="mr-2 size-4" />
      {m.circles_post_notifications_follow()}
    {/if}
  </DropdownContextMenu.Item>

  {#if canDelete}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      {m.common_actions_delete_conversation()}
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
