<script module lang="ts">
  const ROSTER_ROW_CLASS =
    "flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1 py-1 transition-colors hover:bg-muted-foreground/25";
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import ChatArchiveHeaderEntry from "$lib/components/chatArchive/ChatArchiveHeaderEntry.svelte";
  import {
    circleMembersSettingsHref,
    openSettingsLink,
  } from "$lib/components/circleAbout/aboutLinks";
  import ChatRosterSidebar from "$lib/components/connect/roster/ChatRosterSidebar.svelte";
  import { IdentityName, MemberHoverCard } from "$lib/components/identity";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import CircleBookmarks from "$lib/components/teams/bookmarks/CircleBookmarks.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircleMemberCount } from "$lib/hooks/useCircle.svelte";
  import { useCircleMembersPrefetchIntent } from "$lib/prefetches/useCircleMembersPrefetchIntent.svelte";

  interface Props {
    bookmarks: ReadonlyArray<BookmarkRow>;
    bookmarksLoading?: boolean;
    canAddMembers: boolean;
    canManageBookmarks: boolean;
    members: NonNullable<QueryResultType<typeof queries.circles.thisCircle>>["teamMembers"];
    membersLoading?: boolean;
    viewerJoined: boolean;
    slug: string;
    teamId: string;
  }

  const {
    bookmarks,
    bookmarksLoading = false,
    canAddMembers,
    canManageBookmarks,
    members,
    membersLoading = false,
    viewerJoined,
    slug,
    teamId,
  }: Props = $props();

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const memberCount = useCircleMemberCount(() => slug);
  const memberPrefetchIntent = useCircleMembersPrefetchIntent(() => slug);
  const selfMember = $derived(
    viewerJoined && !meMemberQuery.stale ? meMemberQuery.current : undefined,
  );
  const selfLoading = $derived(viewerJoined && (meMemberQuery.incomplete || meMemberQuery.stale));
  const rosterLoading = $derived(membersLoading || selfLoading);
  const hasRosterRows = $derived(selfMember !== undefined || members.length > 0);

  const seeAllLabel = $derived.by(() => {
    const total = memberCount.current;

    if (total === undefined) return undefined;
    if (total.capped) return m.circles_sidebar_members_see_all_capped({ count: total.count });

    return total.count > members.length + Number(viewerJoined)
      ? m.circles_sidebar_members_see_all({ count: total.count })
      : undefined;
  });
</script>

<aside class="hidden xl:col-start-2 xl:row-start-1 xl:block">
  <ChatArchiveHeaderEntry {slug} placement="sidebar" class="-mt-1 mb-5" />
  {#key teamId}
    <CircleBookmarks
      {teamId}
      rows={bookmarks}
      canManage={canManageBookmarks}
      initialLoading={bookmarksLoading}
    />
  {/key}
  <p class="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
    {m.common_labels_members()}
  </p>
  <ul
    class="flex w-full flex-col gap-1"
    aria-label={m.circles_sidebar_members_label()}
    aria-busy={rosterLoading}
  >
    {#if rosterLoading && !hasRosterRows}
      {#each [0, 1, 2] as row (row)}
        <li class="flex min-w-0 items-center gap-2.5 px-1 py-1" aria-hidden="true">
          <Skeleton class="size-6 shrink-0 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
      {/each}
    {:else}
      {#if selfMember}
        <li class="flex min-w-0">
          <MemberHoverCard memberId={selfMember.id} class={ROSTER_ROW_CLASS}>
            <AvatarWrapper
              sizes="24px"
              memberId={selfMember.id}
              user={selfMember.user ?? null}
              class="size-6"
            />
            <p class="min-w-0 truncate text-sm">
              <IdentityName name={userDisplayName(selfMember.user, "") || undefined} />
            </p>
          </MemberHoverCard>
        </li>
      {:else if selfLoading}
        <li class="flex min-w-0 items-center gap-2.5 px-1 py-1" aria-hidden="true">
          <Skeleton class="size-6 shrink-0 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
      {/if}
      {#each members as member (member.id)}
        <li class="flex min-w-0">
          <MemberHoverCard memberId={member.memberId} class={ROSTER_ROW_CLASS}>
            <span aria-hidden="true" class="flex shrink-0">
              <AvatarWrapper
                sizes="24px"
                memberId={member.memberId}
                user={member.member?.user ?? null}
                class="size-6"
                presence
              />
            </span>
            <p class="min-w-0 truncate text-sm">
              <IdentityName name={userDisplayName(member.member?.user, "") || undefined} />
            </p>
          </MemberHoverCard>
        </li>
      {/each}
      {#if seeAllLabel}
        <li>
          <a
            href={circleMembersSettingsHref(slug)}
            class="flex h-8 w-full items-center rounded-md px-1 text-sm text-muted-foreground transition-colors hover:bg-muted-foreground/25 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-team-sidebar-show-more=""
            onclick={openSettingsLink}
          >
            {seeAllLabel}
          </a>
        </li>
      {/if}
      {#if canAddMembers && !rosterLoading}
        <li>
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted-foreground/25 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => openAddMembersDialog(slug)}
            {@attach memberPrefetchIntent.attach}
          >
            <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
              <Plus class="size-3.5" />
            </span>
            <span>{m.circles_sidebar_add_member()}</span>
          </button>
        </li>
      {/if}
    {/if}
  </ul>

  <ChatRosterSidebar {teamId} {slug} />
</aside>
