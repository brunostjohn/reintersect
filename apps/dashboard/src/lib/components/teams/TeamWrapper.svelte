<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Sticker from "@lucide/svelte/icons/sticker";
  import MobileCircleDescription from "@reintersect/connect-svelte/components/MobileCircleDescription";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { MediaQuery } from "svelte/reactivity";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import ChatArchiveHeaderEntry from "$lib/components/chatArchive/ChatArchiveHeaderEntry.svelte";
  import ConnectedReadOnlyBanner from "$lib/components/connect/ConnectedReadOnlyBanner.svelte";
  import ConnectedWelcomeBanner from "$lib/components/connect/ConnectedWelcomeBanner.svelte";
  import ConversionTransitionBanner from "$lib/components/connect/ConversionTransitionBanner.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import {
    hasConnectedWelcome,
    withoutConnectedWelcome,
  } from "$lib/components/connect/connectedLanding";
  import { useChatRosterPeers } from "$lib/components/connect/roster/useChatRosterPeers.svelte";
  import BookmarkChipsStrip from "$lib/components/teams/bookmarks/BookmarkChipsStrip.svelte";
  import CircleActionsTrigger from "$lib/components/teams/CircleActionsTrigger.svelte";
  import CircleBanner from "$lib/components/teams/CircleBanner.svelte";
  import CircleHeaderIdentity from "$lib/components/teams/CircleHeaderIdentity.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { isJoinedMember } from "$lib/components/teams/joinedMember";
  import TeamNotificationSettings from "$lib/components/teams/TeamNotificationSettings.svelte";
  import TeamSidebar from "$lib/components/teams/TeamSidebar.svelte";
  import TeamSkeleton from "$lib/components/teams/TeamSkeleton.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle, useCircleNotificationMute, useCirclePermissions } from "$lib/hooks";
  import { registerActiveCircle } from "$lib/stores/activeCircle.svelte";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[NonNullable<QueryResultType<typeof queries.circles.thisCircle>>]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const circleState = useCircle(() => slug);
  const circle = $derived(circleState.circle);
  const thisCircle = $derived(circleState.thisCircle);
  const { thisCircleQuery } = circleState;
  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug }));
  provideCircleNotificationState(() => teamMemberQuery.current?.notificationMode);

  const circleConnection = useCircleConnection(() => circle?.id);
  const connection = $derived(circleConnection.identity);
  const counterpart = $derived(connection?.counterpart);
  const chatRoster = useChatRosterPeers(() => circle?.id);
  registerActiveCircle(() => (connection?.readOnly ? undefined : circle?.id));

  let dismissedWelcomeHref = $state<string>();
  const welcomed = $derived(
    hasConnectedWelcome(page.url) && page.url.href !== dismissedWelcomeHref,
  );

  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const circleMute = useCircleNotificationMute(() => ({
    member: teamMemberQuery.current,
    teamSlug: slug,
  }));

  const sectionLabel = $derived(
    page.route.id?.endsWith("/app-streams") ? m.circles_apps_label() : null,
  );
  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const sidebarShown = new MediaQuery("min-width: 1280px");
  let descriptionExpanded = $state(false);
  let hasDescriptionOverflow = $state(false);
  const collapsedDescriptionInteractionClass = $derived(
    hasDescriptionOverflow ? "cursor-pointer hover:text-foreground/80" : "cursor-default",
  );

  const dismissWelcome = () => {
    dismissedWelcomeHref = page.url.href;
    replaceState(withoutConnectedWelcome(page.url), page.state);
  };

  const toggleDescription = () => {
    if (hasDescriptionOverflow) descriptionExpanded = !descriptionExpanded;
  };

  const observeDescriptionOverflow =
    (content: string): Attachment<HTMLButtonElement> =>
    (element) => {
      if (!content) return;

      const updateOverflow = () => {
        if (descriptionExpanded) return;

        const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
        const isOverflowing = element.scrollHeight > lineHeight + 1;

        hasDescriptionOverflow = isOverflowing;
      };

      const resizeObserver = new ResizeObserver(updateOverflow);
      resizeObserver.observe(element);
      updateOverflow();

      return () => resizeObserver.disconnect();
    };
</script>

{#if circle}
  {@const { description, emoji, external, name, visibility } = circle}
  <div
    class="relative mx-auto w-full max-w-screen-xl bg-background p-4 pb-4 sm:p-6 lg:p-8 lg:pb-4 desktop:pt-4"
    id="team-wrapper"
  >
    {#if counterpart && connection?.readOnly}
      <ConnectedReadOnlyBanner
        workspace={counterpart.displayName}
        since={connection.readOnlySince}
        ownPeerId={connection.ownPeerId}
        peers={connection.peers}
        class="mb-4"
      />
    {:else if counterpart && connection?.live && welcomed}
      <ConnectedWelcomeBanner
        workspace={counterpart.displayName}
        ondismiss={dismissWelcome}
        class="mb-4"
      />
    {/if}
    <ConversionTransitionBanner teamId={circle.id} class="mb-4" />
    <div
      class="relative aspect-[3_/_1] h-fit w-full overflow-hidden rounded-t-lg [mask-image:linear-gradient(to_bottom,black_45%,transparent_95%)] sm:aspect-[44_/_9]"
    >
      <CircleBanner image={circle.image} {slug} />
    </div>

    <div class="relative z-10 -mt-[1.6667%] pt-0.5 sm:-mt-[1.0227%]">
      <div class="flex min-h-11 items-start justify-between gap-3 sm:min-h-8 sm:gap-8">
        <div
          class="flex min-w-0 flex-1 items-center gap-x-3 gap-y-1 pl-2 sm:min-h-8 sm:flex-wrap sm:pl-3"
        >
          <CircleHeaderIdentity
            {slug}
            {emoji}
            {name}
            {external}
            {connection}
            connectionSettled={circleConnection.complete}
            canManage={canEdit}
            {sectionLabel}
            rosterCount={chatRoster.live?.rosterCount}
            class="min-w-0 flex-1 sm:order-1 sm:flex-initial"
          />
          {#if description}
            <span
              class={descriptionExpanded
                ? "order-2 hidden text-[13px] leading-[1.6] text-border"
                : "order-2 hidden text-[13px] leading-[1.6] text-border sm:inline"}
              aria-hidden="true"
              >|</span
            >
            <button
              type="button"
              {@attach observeDescriptionOverflow(description)}
              class={`hidden min-w-0 overflow-hidden whitespace-pre-wrap rounded-sm text-left text-[13px] leading-[1.6] [-webkit-box-orient:vertical] [text-wrap:pretty] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:[display:-webkit-box] ${descriptionExpanded ? "order-4 w-full max-w-full flex-[1_0_100%] cursor-pointer pt-0.5 text-foreground/80 [-webkit-line-clamp:6]" : `order-3 max-w-[520px] flex-1 text-muted-foreground [-webkit-line-clamp:1] ${collapsedDescriptionInteractionClass}`}`}
              aria-expanded={hasDescriptionOverflow ? descriptionExpanded : undefined}
              disabled={!hasDescriptionOverflow}
              onclick={hasDescriptionOverflow ? toggleDescription : undefined}
            >
              {description}
            </button>
            {#if hasDescriptionOverflow}
              <button
                type="button"
                class={`hidden size-[22px] shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex ${descriptionExpanded ? "order-3" : "order-4"}`}
                aria-expanded={descriptionExpanded}
                aria-label={descriptionExpanded
                  ? m.circles_description_collapse()
                  : m.circles_description_expand()}
                onclick={toggleDescription}
              >
                <ChevronDown class={`size-3.5 ${descriptionExpanded ? "rotate-180" : ""}`} />
              </button>
            {/if}
          {/if}
        </div>
        <div class="flex shrink-0 -translate-y-2 items-center gap-1 pr-2 sm:translate-y-0 sm:pr-3">
          <TeamNotificationSettings
            teamId={circle.id}
            teamSlug={slug}
            {circleMute}
            notificationMode={teamMemberQuery.current?.notificationMode}
          />
          <CircleActionsTrigger
            teamId={circle.id}
            isOwner={circlePermissions.hasRole("owner")}
            {slug}
            {circleMute}
            notificationMode={teamMemberQuery.current?.notificationMode}
          />
        </div>
      </div>

      {#if description}
        <MobileCircleDescription {description} />
      {/if}

      <ChatArchiveHeaderEntry {slug} class="mt-1.5 pl-2 sm:pl-3 xl:hidden" />

      {#if thisCircleQuery.incomplete || (thisCircle?.bookmarks.length ?? 0) > 0}
        <div class="min-h-14 pt-4 xl:hidden">
          {#if thisCircle}
            <BookmarkChipsStrip
              teamId={circle.id}
              rows={thisCircle.bookmarks}
              canManage={canEdit}
              class="pl-2 sm:pl-3"
            />
          {/if}
        </div>
      {/if}
    </div>

    <div class="pt-7 xl:grid xl:grid-cols-[minmax(0,1fr)_260px] xl:gap-11 xl:items-start">
      {#if thisCircle && sidebarShown.current}
        <TeamSidebar
          members={thisCircle.teamMembers}
          viewerJoined={isJoinedMember(teamMemberQuery.current)}
          {slug}
          canAddMembers={canEdit && visibility === "private"}
          teamId={circle.id}
          canManageBookmarks={canEdit}
          bookmarks={thisCircle.bookmarks}
          bookmarksLoading={thisCircleQuery.incomplete}
          membersLoading={thisCircleQuery.incomplete}
        />
      {/if}
      <div class="min-w-0 xl:col-start-1 xl:row-start-1">
        {@render children?.()}
        {#if thisCircle}
          {@render child?.(thisCircle)}
        {/if}
      </div>
    </div>
  </div>
{:else if thisCircleQuery.notFound}
  <div class="flex h-[400px] flex-col items-center justify-center gap-2">
    <Sticker class="size-10 text-muted-foreground" />
    <p class="max-w-sm text-center text-muted-foreground">
      {m.circles_not_found()}
    </p>
  </div>
{:else if thisCircleQuery.incomplete}
  <TeamSkeleton />
{:else if thisCircleQuery.error}
  <div class="flex h-[400px] flex-col items-center justify-center gap-2">
    <Sticker class="size-10 text-muted-foreground" />
    <p class="max-w-sm text-center text-muted-foreground">
      {m.circles_load_failed()}
    </p>
  </div>
{/if}
