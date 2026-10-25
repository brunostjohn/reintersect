<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CircleChatView, CircleTopbarPlacement } from "./types";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import ScheduleCallDialog from "$lib/components/calls/ScheduleCallDialog.svelte";
  import CircleAboutPanel from "$lib/components/circleAbout/CircleAboutPanel.svelte";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { createPaneIntent } from "$lib/components/circleChat/chat/paneIntent";
  import {
    ConversationPaneLayout,
    ConversationSidePane,
    usePaneNavigation,
  } from "$lib/components/circleChat/pane";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useConnectedCircleParticipants } from "$lib/components/connect/roster/connectedCircleParticipants.svelte";
  import { provideCirclePublicLinks } from "$lib/components/publicLinks/circlePublicLinks.svelte";
  import PublicLinkHost from "$lib/components/publicLinks/PublicLinkHost.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { isJoinedMember } from "$lib/components/teams/joinedMember";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle, useCircleMemberCount, useCirclePermissions } from "$lib/hooks";
  import { CirclePaneMemory } from "$lib/preferences/circlePaneMemory.svelte";
  import { useCirclePanePrefetch } from "$lib/prefetches/useCirclePanePrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { registerActiveCircle } from "$lib/stores/activeCircle.svelte";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import CircleShellBanners from "./CircleShellBanners.svelte";
  import CircleTopbar from "./CircleTopbar.svelte";
  import { useChatCallStart } from "./chatCallStart.svelte";
  import { useCircleCallMenu } from "./circleCallMenu.svelte";
  import { circleTopbarParticipants } from "./circleTopbarParticipants";
  import { useCircleNeedsMe } from "./needsMe.svelte";
  import { useCircleThisWeek } from "./thisWeek.svelte";

  interface Props {
    slug: string;
    view: CircleChatView;
    conversationId?: string;
    children: Snippet;
  }

  const { slug, view, conversationId, children }: Props = $props();

  const appShell = useAppShellContext();
  const circleState = useCircle(() => slug);
  const memberCount = useCircleMemberCount(() => slug);
  const permissions = useCirclePermissions(() => ({ slug }));
  const isTabletOrBelow = new IsTabletOrBelow();

  const circle = $derived(circleState.circle);
  const teamId = $derived(circle?.id);
  const circleConnection = useCircleConnection(() => teamId);
  const connectedParticipants = useConnectedCircleParticipants(() => teamId);
  const needsMe = useCircleNeedsMe(() => teamId);
  const thisWeek = useCircleThisWeek(() => teamId);
  const paneMemory = new CirclePaneMemory(() => teamId);
  const paneNav = usePaneNavigation({
    teamSlug: () => slug,
    view: () => view,
    canonicalId: () => conversationId,
    memory: paneMemory,
    jumpInChat: (messageId) => chat.jumpToMessage(messageId),
  });
  const paneIntent = createPaneIntent();
  const chat = provideChatInteraction({
    teamId: () => teamId ?? "",
    teamSlug: () => slug,
    onOpenConversation: (postId) => paneNav.open(postId),
    paneIntent: () => paneIntent,
  });

  const rememberedPane = $derived(
    paneNav.remembered?.kind === "conversation" ? { postId: paneNav.remembered.postId } : undefined,
  );
  const prefetchPane = $derived(paneIntent.target ?? rememberedPane);

  useCirclePanePrefetch(() => ({
    target:
      teamId === undefined || prefetchPane === undefined ? undefined : { teamId, ...prefetchPane },
    ttl: INTENT_PREFETCH_TTL,
  }));

  const callStart = useChatCallStart(() => ({ teamId: teamId ?? "", teamSlug: slug }));
  const callMenu = useCircleCallMenu(() => ({
    teamId: teamId ?? "",
    teamSlug: slug,
    start: callStart,
    onSchedule: () => {
      scheduleOpen = true;
    },
  }));

  let scheduleOpen = $state(false);

  const recordRoom = () => void (callMenu.live ? callMenu.request() : callStart.startRoom());

  provideCircleWritable(() => circleConnection.writable);
  provideCallNoun(() => "meeting");
  provideCircleNotificationState(() => permissions.member?.notificationMode);
  provideCirclePublicLinks(() => teamId);
  registerActiveCircle(() => (circleConnection.readOnly ? undefined : teamId));

  const loadState = $derived.by(() => {
    const query = circleState.thisCircleQuery;

    if (circle) return "ready";

    return !query.stale && (query.error || query.notFound) ? "error" : "loading";
  });
  const topbarCircle = $derived(
    circle && { id: circle.id, emoji: circle.emoji, name: circle.name, external: circle.external },
  );
  const topbarCall = $derived(
    callStart.enabled && permissions.member !== undefined && circleConnection.writable
      ? { menu: callMenu, pending: callStart.pending, recordRoom }
      : undefined,
  );
  const externalMembers = $derived(
    connectedParticipants.rows.map((actor) => ({
      id: actor.id,
      memberId: actor.id,
      user: null,
      external: { displayName: actor.displayName, avatarUrl: actor.avatarUrl },
    })),
  );
  const localMembers = $derived(
    (circleState.thisCircle?.teamMembers ?? []).map(({ id, memberId, member }) => ({
      id,
      memberId,
      user: member?.user ?? null,
    })),
  );
  const selfQuery = useZeroQuery(() =>
    externalMembers.length > 0 && localMembers.length === 0 && isJoinedMember(permissions.member)
      ? queries.people.meMember()
      : undefined,
  );
  const self = $derived.by(() => {
    const membership = permissions.member;
    const member = selfQuery.stale ? undefined : selfQuery.current;

    if (!(isJoinedMember(membership) && membership && member)) return;

    return { id: membership.id, memberId: member.id, user: member.user ?? null };
  });
  const members = $derived(
    circleTopbarParticipants({ local: localMembers, self, external: externalMembers }),
  );
  const participantCount = $derived.by(() => {
    const local = memberCount.current;
    const connected = connectedParticipants.count;

    if (!(local && connected)) return;

    return { count: local.count + connected.count, capped: local.capped || connected.capped };
  });

  $effect(() => {
    if (!isTabletOrBelow.current) return;
    if (page.route.id === null) return;

    return appShell.setMobileTopbar(mobileTopbar);
  });

  $effect(() => {
    if (teamId === undefined) return;

    const properties = { target_circle_id: teamId, view };

    untrack(() => analytics.capture("circle_chat_view_opened", properties));
  });

  $effect(() => {
    if (teamId === undefined || !paneNav.aboutOpen) return;

    untrack(() => {
      if (paneNav.restored) return;

      analytics.capture("circle_about_opened", {
        target_circle_id: teamId,
        from: paneNav.aboutSource,
      });
    });
  });
</script>

{#snippet topbar(placement: CircleTopbarPlacement)}
  <CircleTopbar
    {placement}
    {slug}
    {view}
    {loadState}
    circle={topbarCircle}
    connection={circleConnection.identity}
    connectionSettled={circleConnection.complete}
    canManage={permissions.hasRole(["owner", "admin"])}
    isOwner={permissions.hasRole("owner")}
    member={permissions.member}
    summary={{ thingsThisWeek: thisWeek.count, waitingOnYou: needsMe.label }}
    {members}
    memberCount={participantCount}
    bookmarks={circleState.thisCircle?.bookmarks ?? []}
    aboutOpen={paneNav.aboutOpen}
    call={topbarCall}
    onToggleAbout={() => paneNav.toggleAbout("header")}
    onRetry={() => circleState.thisCircleQuery.refetch()}
  />
{/snippet}

{#snippet mobileTopbar()}
  {@render topbar("phone")}
{/snippet}

<div
  class="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-background"
  data-circle-chat-shell={view}
>
  {#if !isTabletOrBelow.current}
    {@render topbar("page")}
  {/if}

  {#if teamId}
    <CircleShellBanners {teamId} connection={circleConnection.identity} />
  {/if}

  <div class="relative min-h-0 flex-1">
    <ConversationPaneLayout
      content={teamId === undefined ? undefined : paneNav.content}
      instant={paneNav.restored || paneNav.hidden}
      canClose={() => !(chat.focusing || chat.replyTarget !== null)}
      onclose={paneNav.close}
    >
      {@render children()}

      {#snippet pane(placement, shown, dismiss)}
        {#if teamId && circle}
          {#if shown.kind === "about"}
            <CircleAboutPanel {slug} {placement} connection={circleConnection.identity} />
          {:else}
            {@const postId = shown.postId}
            {#key postId}
              <ConversationSidePane
                {teamId}
                teamSlug={slug}
                {postId}
                circleName={circle.name}
                circleEmoji={circle.emoji}
                {placement}
                onclose={() => dismiss(paneNav.close)}
                onopen={paneNav.open}
                onredirect={paneNav.redirect}
                onjump={paneNav.jump}
                onunavailable={paneNav.restored ? paneNav.close : undefined}
                {paneIntent}
              />
            {/key}
          {/if}
        {/if}
      {/snippet}
    </ConversationPaneLayout>
  </div>
</div>

<PublicLinkHost />

{#if teamId && topbarCall}
  <ScheduleCallDialog bind:open={scheduleOpen} {teamId} teamSlug={slug} />
{/if}
