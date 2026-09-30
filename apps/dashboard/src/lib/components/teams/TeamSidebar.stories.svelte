<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_FOLDER_CHILDREN,
    STORY_BOOKMARK_LINKS,
  } from "$lib/components/teams/bookmarks/CircleBookmarksPlayground.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import TeamSidebar from "./TeamSidebar.svelte";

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

<Story asChild name="Members loading">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <AvatarDataStoryProvider showMeMember>
      <TeamSidebar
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
