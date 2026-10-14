<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_FOLDER_CHILDREN,
    STORY_BOOKMARK_LINKS,
  } from "$lib/components/teams/bookmarks/CircleBookmarksPlayground.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import TeamSidebar from "./TeamSidebar.svelte";
  import TeamSidebarStoryZero from "./TeamSidebarStoryZero.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Member sidebar",
    component: TeamSidebar,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";

  type TeamMembers = NonNullable<QueryResultType<typeof queries.circles.thisCircle>>["teamMembers"];

  const members = [
    {
      id: "team-member-story",
      memberId: "member-story",
      member: {
        id: "member-story",
        user: {
          firstName: "Ada",
          lastName: "Lovelace",
          name: "Ada Lovelace",
          image: null,
        },
      },
    },
  ] as unknown as TeamMembers;
  const crowd = Array.from({ length: 12 }, (_, index) => ({
    id: `team-member-crowd-${index}`,
    memberId: `member-crowd-${index}`,
    member: {
      id: `member-crowd-${index}`,
      user: {
        firstName: "Teammate",
        lastName: `${index + 1}`,
        name: `Teammate ${index + 1}`,
        image: null,
      },
    },
  })) as unknown as TeamMembers;
  const membersWithUnloadedUser = [
    {
      id: "team-member-loading-story",
      memberId: "member-loading-story",
      member: { id: "member-loading-story" },
    },
  ] as unknown as TeamMembers;
  const bookmarks = [
    ...STORY_BOOKMARK_LINKS,
    STORY_BOOKMARK_FOLDER,
    ...STORY_BOOKMARK_FOLDER_CHILDREN,
  ];
</script>

<Story asChild name="Populated">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider showMeMember>
      <TeamSidebar
        viewerJoined
        bookmarks={[]}
        canAddMembers
        canManageBookmarks={false}
        {members}
        slug="product"
        teamId="team-story"
      />
    </AvatarDataStoryProvider>
  </CircleBookmarksPlayground>
</Story>

<Story
  asChild
  name="Large circle, capped roster"
  play={async ({ canvasElement }) => {
    await waitFor(() => {
      const link = canvasElement.querySelector("[data-team-sidebar-show-more]");

      expect(link?.textContent).toContain(m.circles_sidebar_members_see_all_capped({ count: 99 }));
      expect(link?.getAttribute("href")).toMatch(/\/settings\/circle\/product\/members$/);
    });
  }}
>
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider>
      <TeamSidebarStoryZero memberCount={300}>
        <TeamSidebar
          viewerJoined={false}
          bookmarks={[]}
          canAddMembers
          canManageBookmarks={false}
          members={crowd}
          slug="product"
          teamId="team-story"
        />
      </TeamSidebarStoryZero>
    </AvatarDataStoryProvider>
  </CircleBookmarksPlayground>
</Story>

<Story
  asChild
  name="Midsize circle, see all members"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-team-sidebar-show-more]")?.textContent).toContain(
        m.circles_sidebar_members_see_all({ count: 40 }),
      ),
    );
  }}
>
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider showMeMember>
      <TeamSidebarStoryZero memberCount={40}>
        <TeamSidebar
          viewerJoined
          bookmarks={[]}
          canAddMembers
          canManageBookmarks={false}
          members={crowd}
          slug="product"
          teamId="team-story"
        />
      </TeamSidebarStoryZero>
    </AvatarDataStoryProvider>
  </CircleBookmarksPlayground>
</Story>

<Story asChild name="Members loading">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider showMeMember>
      <TeamSidebar
        viewerJoined
        bookmarks={[]}
        canAddMembers
        canManageBookmarks={false}
        members={[]}
        membersLoading
        slug="product"
        teamId="team-story"
      />
    </AvatarDataStoryProvider>
  </CircleBookmarksPlayground>
</Story>

<Story asChild name="Joined users unavailable">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider>
      <TeamSidebar
        viewerJoined
        bookmarks={[]}
        canAddMembers={false}
        canManageBookmarks={false}
        members={[]}
        slug="product"
        teamId="team-story"
      />
    </AvatarDataStoryProvider>
  </CircleBookmarksPlayground>
</Story>

<Story asChild name="Member identity loading">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider>
      <TeamSidebar
        viewerJoined
        bookmarks={[]}
        canAddMembers={false}
        canManageBookmarks={false}
        members={membersWithUnloadedUser}
        slug="product"
        teamId="team-story"
      />
    </AvatarDataStoryProvider>
  </CircleBookmarksPlayground>
</Story>

<Story asChild name="With bookmarks">
  <CircleBookmarksPlayground state="populated" admin withFolders>
    <TeamSidebar
      viewerJoined
      {bookmarks}
      canAddMembers
      canManageBookmarks
      {members}
      slug="product"
      teamId="team-story"
    />
  </CircleBookmarksPlayground>
</Story>

<Story asChild name="Cached members and bookmarks">
  <CircleBookmarksPlayground state="populated" admin withFolders>
    <TeamSidebar
      viewerJoined
      {bookmarks}
      bookmarksLoading
      canAddMembers
      canManageBookmarks
      {members}
      membersLoading
      slug="product"
      teamId="team-story"
    />
  </CircleBookmarksPlayground>
</Story>
