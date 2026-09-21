<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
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
</script>

<Story asChild name="Populated">
  <AvatarDataStoryProvider showMeMember>
    <TeamSidebar canAddMembers {members} slug="product" />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Joined users unavailable">
  <AvatarDataStoryProvider>
    <TeamSidebar canAddMembers={false} members={[]} slug="product" />
  </AvatarDataStoryProvider>
</Story>
