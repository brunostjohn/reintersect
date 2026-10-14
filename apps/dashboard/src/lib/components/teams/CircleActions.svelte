<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import Blocks from "@lucide/svelte/icons/blocks";
  import Bookmark from "@lucide/svelte/icons/bookmark";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Settings from "@lucide/svelte/icons/settings";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import AddConnectionMenuItem from "$lib/components/connect/AddConnectionMenuItem.svelte";
  import { FavouriteMenuItems } from "$lib/components/favourites";
  import NotificationMuteMenuItem from "$lib/components/notifications/NotificationMuteMenuItem.svelte";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import { openAddBookmarkDialog, openNewFolderDialog } from "$lib/components/teams/bookmarks";
  import CircleAppStreamNotificationItems from "$lib/components/teams/CircleAppStreamNotificationItems.svelte";
  import CircleMembershipMenuItems from "$lib/components/teams/CircleMembershipMenuItems.svelte";
  import CircleNotificationModeItems from "$lib/components/teams/CircleNotificationModeItems.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import {
    type CircleNotificationMute,
    type CircleReadStateStore,
    useCirclePermissions,
  } from "$lib/hooks";
  import { preloadRouteCode } from "$lib/prefetches/routeCode";
  import SettingsPrefetch from "$lib/prefetches/SettingsPrefetch.svelte";
  import { useCircleMembersPrefetchIntent } from "$lib/prefetches/useCircleMembersPrefetchIntent.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    circleMute: CircleNotificationMute;
    circleRead?: CircleReadStateStore;
    notificationMode: TeamNotificationMode | undefined;
    slug: string;
    showBookmarkActions?: boolean;
    onLeaveRequest: () => void;
    onConnectRequest?: (connectionId: string | undefined) => void;
    onNavigate?: () => void;
  }

  const {
    circleMute,
    circleRead,
    notificationMode,
    slug,
    showBookmarkActions = false,
    onLeaveRequest,
    onConnectRequest,
    onNavigate,
  }: Props = $props();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const meMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug }));
  const leavePublic = useZeroMutation(() => ({
    mutator: mutators.teamMember.leave,
    errorMessage: m.circles_leave_failed(),
  }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memberPrefetchIntent = useCircleMembersPrefetchIntent(() => slug);
  const settingsIntent = usePrefetchIntent(() => {
    preloadRouteCode({ route: "/settings/circle/[slug]", href: `/settings/circle/${slug}` });
    if (!canEdit) return;

    preloadRouteCode({
      route: "/settings/circle/[slug]/webhooks",
      href: `/settings/circle/${slug}/webhooks`,
    });
  });

  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const canOpenSettings = $derived(circlePermissions.hasRole(["owner", "admin", "member"]));
  const isPublic = $derived(thisCircleQuery.current?.visibility === "public");
  const joined = $derived(meMemberQuery.current?.joinedAt != null);
  const everyones = $derived(thisCircleQuery.current?.joinPolicy === "everyone");
  const canAddMembers = $derived(canEdit && thisCircleQuery.current?.visibility === "private");
  const bookmarksAtLimit = $derived(
    (thisCircleQuery.current?.bookmarks.length ?? 0) >= TEAM_BOOKMARK_LIMIT,
  );

  const copyCircleLink = () => {
    void copyTextToClipboard(page.url.href).catch((error) => {
      standardErrorHandler(m.circles_actions_copy_link_failed(), error);
    });
  };
</script>

{#if thisCircleQuery.current}
  <FavouriteMenuItems target={{ _tag: "team", teamId: thisCircleQuery.current.id }} />
  <CircleMembershipMenuItems
    teamId={thisCircleQuery.current.id}
    peeking={isPublic && meMemberQuery.current !== undefined && !joined}
  />
{/if}

{#if canAddMembers}
  <div {@attach memberPrefetchIntent.attach}>
    <DropdownContextMenu.Item onSelect={() => openAddMembersDialog(slug)}>
      <UserPlus class="mr-2 size-4" />
      <span>{m.circles_actions_add_members()}</span>
    </DropdownContextMenu.Item>
  </div>
{/if}

{#if onConnectRequest && canEdit && thisCircleQuery.current?.external}
  <AddConnectionMenuItem teamId={thisCircleQuery.current.id} onSelect={onConnectRequest} />
{/if}

{#if showBookmarkActions && canEdit && thisCircleQuery.current}
  {@const teamId = thisCircleQuery.current.id}
  <DropdownContextMenu.Item
    disabled={bookmarksAtLimit}
    onSelect={() => openAddBookmarkDialog({ teamId, parentId: null })}
  >
    <Bookmark class="mr-2 size-4" />
    <span>{m.circles_bookmarks_add()}</span>
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item onSelect={() => openNewFolderDialog({ teamId })}>
    <FolderPlus class="mr-2 size-4" />
    <span>{m.circles_bookmarks_new_folder()}</span>
  </DropdownContextMenu.Item>
{/if}

{#if canOpenSettings}
  {#if settingsIntent.active}
    <SettingsPrefetch href={`/settings/circle/${slug}`} />
  {/if}
  <div {@attach settingsIntent.attach}>
    <DropdownContextMenu.Item
      deferSelectUntilClosed
      onSelect={() => {
      onNavigate?.();
      void goto(`/settings/circle/${slug}`, {
        state: { settingsReturnMeToUrl: page.url.pathname },
      });
    }}
    >
      <Settings class="mr-2 size-4" />
      <span>{m.circles_actions_circle_settings()}</span>
    </DropdownContextMenu.Item>

    {#if canEdit}
      <DropdownContextMenu.Item
        deferSelectUntilClosed
        onSelect={() => {
      onNavigate?.();
      void goto(`/settings/circle/${slug}/webhooks?new=1`, {
        state: { settingsReturnMeToUrl: page.url.pathname },
      });
    }}
      >
        <Blocks class="mr-2 size-4" />
        <span>{m.circles_apps_empty_add()}</span>
      </DropdownContextMenu.Item>
    {/if}
  </div>
{/if}

<DropdownContextMenu.Item onSelect={copyCircleLink}>
  <Copy class="mr-2 size-4" />
  <span>{m.common_actions_copy_link()}</span>
</DropdownContextMenu.Item>

{#if circleRead?.isUnread}
  <DropdownContextMenu.Item onSelect={circleRead.markRead}>
    <Check class="mr-2 size-4" />
    <span>{m.common_actions_mark_as_read()}</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Separator />

<NotificationMuteMenuItem mute={circleMute} description={m.circles_mute_description()} showIcon />

<DropdownContextMenu.Sub mobileTitle={m.common_labels_notifications()}>
  <DropdownContextMenu.SubTrigger>
    <SlidersHorizontal class="mr-2 size-4" />
    <span>{m.common_labels_notifications()}</span>
  </DropdownContextMenu.SubTrigger>
  <DropdownContextMenu.SubContent>
    <CircleNotificationModeItems teamSlug={slug} {notificationMode} />
    {#if thisCircleQuery.current}
      <CircleAppStreamNotificationItems teamId={thisCircleQuery.current.id} teamSlug={slug} />
    {/if}
  </DropdownContextMenu.SubContent>
</DropdownContextMenu.Sub>

{#if !isPublic}
  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item destructive onSelect={onLeaveRequest}>
    <LogOut class="mr-2 size-4" />
    <span>{m.circles_actions_leave_circle()}</span>
  </DropdownContextMenu.Item>
{:else if joined && !everyones && thisCircleQuery.current}
  {@const teamId = thisCircleQuery.current.id}
  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item
    disabled={leavePublic.isPending}
    onSelect={() => void leavePublic.mutate({ teamId })}
  >
    <LogOut class="mr-2 size-4" />
    <span>{m.circles_actions_leave_circle()}</span>
  </DropdownContextMenu.Item>
{/if}
