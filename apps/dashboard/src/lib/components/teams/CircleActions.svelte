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
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { goto, preloadCode } from "$app/navigation";
  import { page } from "$app/state";
  import AddConnectionMenuItem from "$lib/components/connect/AddConnectionMenuItem.svelte";
  import { FavouriteMenuItems } from "$lib/components/favourites";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import { openAddBookmarkDialog, openNewFolderDialog } from "$lib/components/teams/bookmarks";
  import CircleAppStreamNotificationItems from "$lib/components/teams/CircleAppStreamNotificationItems.svelte";
  import CircleNotificationModeItems from "$lib/components/teams/CircleNotificationModeItems.svelte";
  import CircleNotificationMuteMenuItem from "$lib/components/teams/CircleNotificationMuteMenuItem.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    type CircleNotificationMute,
    type CircleReadStateStore,
    useCirclePermissions,
  } from "$lib/hooks";
  import { useOrgMembersPrefetchIntent } from "$lib/prefetches/useOrgMembersPrefetchIntent.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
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
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memberPrefetchIntent = useOrgMembersPrefetchIntent();
  const settingsIntent = usePrefetchIntent(() => {
    void preloadCode(`/settings/circle/${slug}`).catch(() => undefined);
    void preloadCode(`/settings/circle/${slug}/apps`).catch(() => undefined);
  });
  usePrefetch(() => ({
    queries: settingsIntent.active ? queries.circles.findBySlug({ teamSlug: slug }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: settingsIntent.active ? queries.circles.meMember({ teamSlug: slug }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: settingsIntent.active
      ? queries.circles.members({ circleSlug: slug, searchValue: undefined })
      : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries:
      settingsIntent.active && thisCircleQuery.current
        ? queries.appStreams.forCircle({ teamId: thisCircleQuery.current.id })
        : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const canOpenSettings = $derived(circlePermissions.hasRole(["owner", "admin", "member"]));
  const isPublic = $derived(thisCircleQuery.current?.visibility === "public");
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
      void goto(`/settings/circle/${slug}/apps?new=1`, {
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

<CircleNotificationMuteMenuItem {circleMute} showIcon />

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
{/if}
