<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import MemberDrawer from "./MemberDrawer.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Member drawer",
    component: MemberDrawer,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import type { MemberDrawerDetails } from "$lib/components/teams/membersTable/types";

  const member: MemberDrawerDetails = {
    email: "ada@example.com",
    firstName: "Ada",
    lastName: "Lovelace",
    memberId: "member-story",
    memberRole: "member",
    subtitle: "Building the future of computing",
    user: {
      id: "user-story",
      name: "Ada Lovelace",
      email: "ada@example.com",
      emailVerified: true,
      image: null,
      imageTransformedAt: null,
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
      productsUsed: [],
    },
  };
</script>

<Story asChild name="Open">
  <AvatarDataStoryProvider>
    <MemberDrawer open {member} myRole="admin" slug="product" visibility="public" />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Closed">
  <AvatarDataStoryProvider>
    <MemberDrawer open={false} {member} myRole="admin" slug="product" visibility="public" />
  </AvatarDataStoryProvider>
</Story>
