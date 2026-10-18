<script module lang="ts">
  const TITLE_CLASS = "min-w-0 flex-1 truncate text-sm font-medium text-foreground";

  const SKELETON_ROWS = ["w-3/5", "w-2/5", "w-1/2"];
</script>

<script lang="ts">
  import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { CircleAboutPlacement } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Settings from "@lucide/svelte/icons/settings";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, cn, Drawer, Skeleton, SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import ReintersectRosterSidebar from "$lib/components/connect/roster/ReintersectRosterSidebar.svelte";
  import { isJoinedMember } from "$lib/components/teams/joinedMember";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle, useCircleMemberCount, useCirclePermissions } from "$lib/hooks";
  import AboutBookmarks from "./AboutBookmarks.svelte";
  import AboutConnection from "./AboutConnection.svelte";
  import AboutIdentity from "./AboutIdentity.svelte";
  import AboutMembers from "./AboutMembers.svelte";
  import { circleSettingsHref, openSettingsLink } from "./aboutLinks";
  import { ABOUT_ROW_CLASS } from "./aboutRows";
  import CircleBannerStrip from "./CircleBannerStrip.svelte";
  import { circleCardCircle, circleMembers } from "./circleCard";

  interface Props {
    slug: string;
    placement: CircleAboutPlacement;
    connection: ReturnType<typeof connectIdentity> | undefined;
    onclose: () => void;
  }

  const { slug, placement, connection, onclose }: Props = $props();

  const circleState = useCircle(() => slug);
  const memberCount = useCircleMemberCount(() => slug);
  const permissions = useCirclePermissions(() => ({ slug }));
  const selfQuery = useZeroQuery(() => queries.people.meMember());

  const thisCircle = $derived(circleState.thisCircle);
  const circle = $derived(thisCircle && circleCardCircle(thisCircle));
  const status = $derived.by(() => {
    const query = circleState.thisCircleQuery;

    if (thisCircle) return "ready";

    return !query.stale && (query.error || query.notFound) ? "error" : "loading";
  });
  const canManage = $derived(permissions.hasRole(["owner", "admin"]));
  const canOpenSettings = $derived(permissions.hasRole(["owner", "admin", "member"]));
  const self = $derived.by(() => {
    const membership = permissions.member;
    const member = selfQuery.stale ? undefined : selfQuery.current;

    if (!(isJoinedMember(membership) && membership && member)) return [];

    return [
      {
        id: membership.id,
        memberId: member.id,
        name: userDisplayName(member.user, ""),
        user: member.user ?? null,
      },
    ];
  });
  const members = $derived(thisCircle ? [...self, ...circleMembers(thisCircle)] : []);
  const title = $derived(
    circle ? m.circle_about_label({ name: circle.name }) : m.circle_about_title(),
  );
</script>

<section
  class="flex h-full min-h-0 w-full min-w-0 flex-col bg-background"
  aria-label={title}
  data-circle-about={slug}
  data-circle-about-state={status}
>
  <header
    class={cn(
      "flex h-12 shrink-0 items-center gap-1 border-b border-border/70",
      placement === "drawer" ? "px-2" : "pl-4 pr-2",
    )}
  >
    {#if placement === "drawer"}
      <Button
        variant="ghost"
        size="icon"
        class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        aria-label={m.circle_about_close()}
        onclick={onclose}
      >
        <ChevronDown class="size-4" />
      </Button>
      <Drawer.Title class={TITLE_CLASS}>{m.circle_about_title()}</Drawer.Title>
    {:else}
      <h2 class={TITLE_CLASS}>{m.circle_about_title()}</h2>
      <Button
        variant="ghost"
        size="icon"
        class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        aria-label={m.circle_about_close()}
        onclick={onclose}
      >
        <X class="size-4" />
      </Button>
    {/if}
  </header>

  <div
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-4"
    aria-busy={status === "loading"}
    data-vaul-no-drag
  >
    {#if status === "ready" && circle && thisCircle}
      <div class="flex flex-col gap-6">
        {#if circle.image}
          <CircleBannerStrip
            image={circle.image}
            sizes="(max-width: 767px) 100vw, 40vw"
            class="rounded-lg"
          />
        {/if}

        <AboutIdentity {circle} {canManage} />

        <AboutBookmarks teamId={circle.id} rows={thisCircle.bookmarks} {canManage} />

        <AboutMembers
          {slug}
          {members}
          count={memberCount.current}
          canAddMembers={canManage && circle.visibility === "private"}
        />

        <ReintersectRosterSidebar teamId={circle.id} {slug} />

        {#if connection?.counterpart}
          <AboutConnection {connection} />
        {/if}

        {#if canOpenSettings}
          <a
            href={circleSettingsHref(slug)}
            class="{ABOUT_ROW_CLASS} text-muted-foreground hover:text-foreground"
            data-circle-about-settings=""
            onclick={openSettingsLink}
          >
            <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
              <Settings class="size-4" />
            </span>
            <span class="text-[13px] leading-5">{m.circles_actions_circle_settings()}</span>
          </a>
        {/if}
      </div>
    {:else if status === "error"}
      <p
        class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5 text-muted-foreground"
        role="alert"
      >
        {m.circle_about_load_failed()}
        <button
          type="button"
          class="rounded-sm font-medium text-foreground/80 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => circleState.thisCircleQuery.refetch()}
        >
          {m.common_actions_try_again()}
        </button>
      </p>
    {:else}
      <div class="flex flex-col gap-6" aria-hidden="true">
        <SkeletonContext group="circle-about-skeleton" timeToShowMs={500}>
          <div class="flex flex-col gap-2">
            <div class="flex items-center gap-2.5">
              <span class="flex size-9 shrink-0 items-center justify-center">
                <Skeleton class="size-7 rounded-md" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex h-5 items-center"><Skeleton class="h-3.5 w-32" /></div>
                <div class="mt-0.5 flex h-4 items-center"><Skeleton class="h-3 w-14" /></div>
              </div>
            </div>
            <Skeleton class="h-3 w-4/5" />
            <Skeleton class="h-3 w-3/5" />
          </div>
        </SkeletonContext>
        <SkeletonContext group="circle-about-skeleton" timeToShowMs={500}>
          <div class="flex flex-col gap-3">
            <Skeleton class="h-3 w-20" />
            <Skeleton class="h-4 w-2/3" />
            <Skeleton class="h-4 w-1/2" />
          </div>
        </SkeletonContext>
        <SkeletonContext group="circle-about-skeleton" timeToShowMs={500}>
          <div class="flex flex-col gap-3">
            <Skeleton class="h-3 w-16" />
            {#each SKELETON_ROWS as width (width)}
              <div class="flex items-center gap-2.5">
                <Skeleton class="size-6 shrink-0 rounded-full" />
                <Skeleton class={cn("h-3", width)} />
              </div>
            {/each}
          </div>
        </SkeletonContext>
      </div>
    {/if}
  </div>
</section>
