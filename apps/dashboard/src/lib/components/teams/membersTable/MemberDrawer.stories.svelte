<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MemberMutationStoryProvider from "$lib/components/ui/settings/parts/organisation/membersTable/MemberMutationStoryProvider.svelte";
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
    memberId: "member-ada",
    memberRole: "member",
    subtitle: "Building the future of computing",
    user: {
      name: "Ada Lovelace",
      email: "ada@example.com",
      image: null,
      imageTransformedAt: null,
      firstName: "Ada",
      lastName: "Lovelace",
    },
  };
</script>

<Story asChild name="Open">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <MemberDrawer open {member} myRole="admin" slug="product" visibility="private" />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Public circle">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <MemberDrawer open {member} myRole="admin" slug="product" visibility="public" />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Viewer is a member">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <MemberDrawer open {member} myRole="member" slug="product" visibility="private" />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Closed">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <MemberDrawer open={false} {member} myRole="admin" slug="product" visibility="private" />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>
