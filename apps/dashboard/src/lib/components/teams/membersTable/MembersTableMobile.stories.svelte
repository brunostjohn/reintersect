<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import MembersTableMobile from "./MembersTableMobile.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Members table mobile",
    component: MembersTableMobile,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import type { CircleMember } from "$lib/components/teams/membersTable/types";

  const members = [
    {
      id: "team-member-story",
      memberId: "member-story",
      role: "member",
      member: {
        id: "member-story",
        user: {
          id: "user-story",
          name: "Ada Lovelace",
          email: "ada@example.com",
          emailVerified: true,
          image: null,
          createdAt: 0,
          updatedAt: 0,
          stripeCustomerId: null,
          role: null,
          banned: null,
          banReason: null,
          banExpires: null,
          twoFactorEnabled: null,
          normalizedEmail: null,
          firstName: "Ada",
          lastName: "Lovelace",
        },
      },
    },
  ] as unknown as CircleMember[];
</script>

<Story asChild name="Populated">
  <AvatarDataStoryProvider>
    <MembersTableMobile {members} onSelect={() => undefined} />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Empty">
  <AvatarDataStoryProvider>
    <MembersTableMobile members={[]} onSelect={() => undefined} />
  </AvatarDataStoryProvider>
</Story>
