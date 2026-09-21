<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import Brain from "@lucide/svelte/icons/brain";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Settings from "@lucide/svelte/icons/settings";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { FavouriteMenuItems } from "$lib/components/favourites";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import CircleNotificationModeItems from "$lib/components/teams/CircleNotificationModeItems.svelte";
  import CircleNotificationMuteMenuItem from "$lib/components/teams/CircleNotificationMuteMenuItem.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    type CircleNotificationMute,
    type CircleReadStateStore,
    useAgentMemoryFeature,
    useCirclePermissions,
  } from "$lib/hooks";
  import { useOrgMembersPrefetchIntent } from "$lib/prefetches/useOrgMembersPrefetchIntent.svelte";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    circleMute: CircleNotificationMute;
    circleRead?: CircleReadStateStore;
    notificationMode: TeamNotificationMode | null | undefined;
    slug: string;
    onLeaveRequest: () => void;
  }

  const { circleMute, circleRead, notificationMode, slug, onLeaveRequest }: Props = $props();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memoryFeature = useAgentMemoryFeature();
  const memberPrefetchIntent = useOrgMembersPrefetchIntent();

  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const isPublic = $derived(thisCircleQuery.current?.visibility === "public");
  const canAddMembers = $derived(canEdit && thisCircleQuery.current?.visibility === "private");

  const copyCircleLink = () => {
    void copyTextToClipboard(page.url.href).catch((error) => {
      standardErrorHandler("Failed to copy circle link", error);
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
      <span>Add members</span>
    </DropdownContextMenu.Item>
  </div>
{/if}

{#if canEdit}
  <DropdownContextMenu.Item
    onSelect={() => {
      void goto(`/settings/circle/${slug}`, {
        state: { settingsReturnMeToUrl: page.url.pathname },
      });
    }}
  >
    <Settings class="mr-2 size-4" />
    <span>Edit circle</span>
  </DropdownContextMenu.Item>
{/if}

{#if memoryFeature.current}
  <DropdownContextMenu.Item
    onSelect={() => {
      void goto(`/settings/circle/${slug}/memory`, {
        state: { settingsReturnMeToUrl: page.url.pathname },
      });
    }}
  >
    <Brain class="mr-2 size-4" />
    <span>Circle memory</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Item onSelect={copyCircleLink}>
  <Copy class="mr-2 size-4" />
  <span>Copy link</span>
</DropdownContextMenu.Item>

{#if circleRead?.isUnread}
  <DropdownContextMenu.Item onSelect={circleRead.markRead}>
    <Check class="mr-2 size-4" />
    <span>Mark as read</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Separator />

<CircleNotificationMuteMenuItem {circleMute} showIcon />

<DropdownContextMenu.Sub mobileTitle="Notifications">
  <DropdownContextMenu.SubTrigger>
    <SlidersHorizontal class="mr-2 size-4" />
    <span>Notifications</span>
  </DropdownContextMenu.SubTrigger>
  <DropdownContextMenu.SubContent>
    <CircleNotificationModeItems teamSlug={slug} {notificationMode} />
  </DropdownContextMenu.SubContent>
</DropdownContextMenu.Sub>

{#if !isPublic}
  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item destructive onSelect={onLeaveRequest}>
    <LogOut class="mr-2 size-4" />
    <span>Leave circle</span>
  </DropdownContextMenu.Item>
{/if}
