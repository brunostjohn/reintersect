<script lang="ts">
  import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { NotificationMuteWindow } from "@reintersect/effect/schema";
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { CircleMemberCount } from "$lib/components/circleAbout/types";
  import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
  import type {
    CircleChatView,
    CircleTopbarCall,
    CircleTopbarCircle,
    CircleTopbarLoadState,
    CircleTopbarMember,
    CircleTopbarPlacement,
    CircleTopbarSummary,
  } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Info from "@lucide/svelte/icons/info";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import {
    CONVERSATIONS_PAGE_SIZE,
    getCircleChatConversationsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import CircleBookmarksButton from "$lib/components/circleAbout/CircleBookmarksButton.svelte";
  import FaceStack from "$lib/components/circleChat/primitives/FaceStack.svelte";
  import CircleActionsTrigger from "$lib/components/teams/CircleActionsTrigger.svelte";
  import CircleHeaderIdentity from "$lib/components/teams/CircleHeaderIdentity.svelte";
  import TeamNotificationSettings from "$lib/components/teams/TeamNotificationSettings.svelte";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useCircleNotificationMute } from "$lib/hooks";
  import SettingsPrefetch from "$lib/prefetches/SettingsPrefetch.svelte";
  import { useCircleAboutPrefetch } from "$lib/prefetches/useCircleAboutPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import CircleCallButton from "./CircleCallButton.svelte";
  import { CIRCLE_CHAT_VIEW_ITEMS } from "./circleViewItems";
  import { circleChatViewPath } from "./circleViews";
  import RecordRoomButton from "./RecordRoomButton.svelte";

  interface TopbarMember extends NotificationMuteWindow {
    notificationMode: TeamNotificationMode;
  }

  interface Props {
    placement: CircleTopbarPlacement;
    slug: string;
    view: CircleChatView;
    loadState: CircleTopbarLoadState;
    circle: CircleTopbarCircle | undefined;
    connection: ReturnType<typeof connectIdentity> | undefined;
    connectionSettled: boolean;
    canManage: boolean;
    isOwner: boolean;
    member: TopbarMember | undefined;
    summary: CircleTopbarSummary;
    members: ReadonlyArray<CircleTopbarMember>;
    memberCount: CircleMemberCount | undefined;
    bookmarks: ReadonlyArray<BookmarkRow>;
    aboutOpen: boolean;
    call?: CircleTopbarCall;
    onToggleAbout: () => void;
    onRetry: () => void;
  }

  const {
    placement,
    slug,
    view,
    loadState,
    circle,
    connection,
    connectionSettled,
    canManage,
    isOwner,
    member,
    summary,
    members,
    memberCount,
    bookmarks,
    aboutOpen,
    call,
    onToggleAbout,
    onRetry,
  }: Props = $props();

  const MEMBER_STACK_MAX = 3;
  const IDENTITY_CLASS = [
    "min-w-0 items-center gap-x-2 sm:gap-x-2 [--circle-title-size:15px] sm:[--circle-title-size:15px] [&_h1]:truncate",
    "[&>span:first-child]:w-auto [&>span:first-child>span]:text-[18px]",
  ].join(" ");

  const circleMute = useCircleNotificationMute(() => ({ member, teamSlug: slug }));
  const aboutIntent = usePrefetchIntent();
  const waitingIntent = usePrefetchIntent();
  const membersIntent = usePrefetchIntent();

  const waitingTeamId = $derived(waitingIntent.active ? circle?.id : undefined);

  useCircleAboutPrefetch(() => ({
    bookmarks: aboutIntent.active ? bookmarks : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries:
      waitingTeamId === undefined
        ? undefined
        : getCircleChatConversationsPageQuery({
            teamId: waitingTeamId,
            tab: "needsMe",
            dir: "backward",
            limit: CONVERSATIONS_PAGE_SIZE,
            start: null,
          }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries:
      waitingTeamId === undefined
        ? undefined
        : queries.circleChat.statuses({ teamId: waitingTeamId }),
    ttl: INTENT_PREFETCH_TTL,
  }));

  const sectionLabel = $derived(view === "chat" ? null : CIRCLE_CHAT_VIEW_ITEMS[view].label());
  const waitingHref = $derived(
    `${circleChatViewPath({ teamSlug: slug, view: "conversations" })}?tab=needsMe`,
  );
  const membersHref = $derived(resolve(`/settings/circle/${slug}/members`));
  const membersLabel = $derived.by(() => {
    if (memberCount === undefined) return undefined;

    const { count, capped } = memberCount;

    return capped
      ? m.circle_chat_shell_topbar_members_capped({ count })
      : m.circle_chat_shell_topbar_members({ count });
  });
  const memberCountText = $derived(
    memberCount?.capped ? m.common_counts_capped({ count: memberCount.count }) : memberCount?.count,
  );
  const hasSummary = $derived(Boolean(summary.thingsThisWeek || summary.waitingOnYou));

  const openMembers = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    void goto(membersHref, { state: { settingsReturnMeToUrl: page.url.pathname } });
  };
</script>

{#if membersIntent.active}
  <SettingsPrefetch href={membersHref} />
{/if}

{#snippet identity()}
  {#if loadState === "ready" && circle}
    <CircleHeaderIdentity
      {slug}
      emoji={circle.emoji}
      name={circle.name}
      external={circle.external}
      {connection}
      {connectionSettled}
      {canManage}
      {sectionLabel}
      compactConnection={placement === "phone"}
      class={IDENTITY_CLASS}
    />
  {:else if loadState === "error"}
    <div class="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground" role="alert">
      <CircleAlert class="size-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0 truncate">{m.circle_chat_shell_topbar_load_failed()}</span>
      <Button variant="ghost" size="sm" class="h-7 shrink-0 px-2 text-[13px]" onclick={onRetry}>
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else}
    <div class="flex h-7 items-center gap-2" aria-hidden="true">
      <Skeleton class="size-[18px] rounded-md" />
      <Skeleton class="h-3.5 w-28" />
    </div>
  {/if}
{/snippet}

{#snippet aboutButton(name: string)}
  <button
    type="button"
    class="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted/50 aria-expanded:text-foreground max-md:size-11"
    aria-label={m.circle_about_label({ name })}
    aria-expanded={aboutOpen}
    data-circle-about-toggle=""
    onclick={onToggleAbout}
    {@attach aboutIntent.attach}
  >
    <Info class="size-4" aria-hidden="true" />
  </button>
{/snippet}

{#if placement === "phone"}
  <div class="flex min-w-0 flex-1 items-center gap-1" data-circle-topbar="phone">
    <div class="min-w-0 flex-1">{@render identity()}</div>
    {#if loadState === "ready" && circle}
      {@render aboutButton(connection?.counterpart?.displayName ?? circle.name)}
      <CircleActionsTrigger
        teamId={circle.id}
        {isOwner}
        {slug}
        {circleMute}
        notificationMode={member?.notificationMode}
        {call}
      />
    {/if}
  </div>
{:else}
  <header
    data-desktop-titlebar-controls
    data-circle-topbar="page"
    class="@container/circle-topbar relative z-20 flex h-12 shrink-0 items-center gap-3 border-b border-border/70 bg-background px-3"
  >
    <div class="flex min-w-0 flex-1 items-center gap-3">
      {@render identity()}
      {#if loadState === "ready" && hasSummary}
        <span
          class="hidden h-4 w-px shrink-0 bg-border @2xl/circle-topbar:block"
          aria-hidden="true"
        ></span>
        <p
          class="hidden min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground @2xl/circle-topbar:flex"
        >
          {#if summary.thingsThisWeek}
            <span class="min-w-0 truncate">
              {m.circle_chat_shell_topbar_this_week({ count: summary.thingsThisWeek })}
            </span>
          {/if}
          {#if summary.thingsThisWeek && summary.waitingOnYou}
            <span aria-hidden="true">·</span>
          {/if}
          {#if summary.waitingOnYou}
            <a
              href={waitingHref}
              class="shrink-0 rounded-sm font-medium text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {@attach waitingIntent.attach}
            >
              {m.circle_chat_shell_waiting_on_you({ count: summary.waitingOnYou })}
            </a>
          {/if}
        </p>
      {/if}
    </div>
    {#if loadState === "ready" && circle}
      <div class="flex shrink-0 items-center gap-1">
        {#if members.length > 0 && memberCount}
          <a
            href={membersHref}
            onclick={openMembers}
            aria-label={membersLabel}
            data-circle-topbar-members=""
            class="hidden h-8 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium tabular-nums text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @lg/circle-topbar:flex"
            {@attach membersIntent.attach}
          >
            <FaceStack
              faces={members.slice(0, MEMBER_STACK_MAX)}
              key={(person) => person.id}
              size="sm"
            >
              {#snippet face(person)}
                {#if person.external}
                  <ExternalPersonAvatar
                    id={person.id}
                    name={person.external.displayName ?? m.connect_roster_unnamed_person()}
                    imageUrl={person.external.avatarUrl}
                    sizes="20px"
                    class="size-full"
                  />
                {:else}
                  <RowAvatar
                    memberId={person.memberId}
                    user={person.user}
                    sizes="20px"
                    class="size-full"
                  />
                {/if}
              {/snippet}
            </FaceStack>
            <span aria-hidden="true">{memberCountText}</span>
          </a>
        {/if}
        <CircleBookmarksButton teamId={circle.id} rows={bookmarks} {canManage} />
        {#if call}
          <RecordRoomButton
            pending={call.pending}
            live={call.menu.live}
            onrecord={call.recordRoom}
          />
          <CircleCallButton menu={call.menu} />
        {/if}
        <TeamNotificationSettings
          teamId={circle.id}
          teamSlug={slug}
          {circleMute}
          notificationMode={member?.notificationMode}
        />
        {@render aboutButton(connection?.counterpart?.displayName ?? circle.name)}
        <CircleActionsTrigger
          teamId={circle.id}
          {isOwner}
          {slug}
          {circleMute}
          notificationMode={member?.notificationMode}
        />
      </div>
    {/if}
  </header>
{/if}
