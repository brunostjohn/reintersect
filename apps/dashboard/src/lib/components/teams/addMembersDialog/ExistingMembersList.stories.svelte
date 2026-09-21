<script module lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AddMembersDialogStoryProvider from "./AddMembersDialogStoryProvider.svelte";
  import ExistingMembersList from "./ExistingMembersList.svelte";

  type CircleMember = QueryResultType<
    typeof import("@reintersect/zero").queries.circles.members
  >[number];

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Existing members",
    component: ExistingMembersList,
    parameters: { layout: "fullscreen" },
  });

  const initialExistingMembers = [
    {
      id: "circle-member-fabia",
      memberId: "member-fabia",
      role: "member",
      member: {
        id: "member-fabia",
        userId: "user-fabia",
        user: {
          id: "user-fabia",
          firstName: "Fabia",
          lastName: "Becaus",
          name: "Fabia Becaus",
          email: "fabia@example.com",
          image: null,
        },
      },
    },
  ] as CircleMember[];
</script>

<script lang="ts">
  let existingMembers = $state(initialExistingMembers);
</script>

<Story asChild name="Populated">
  <AddMembersDialogStoryProvider open={false} bind:circleMembers={existingMembers}>
    <ExistingMembersList
      slug="design-systems"
      circleName="🎛️ Design systems"
      {existingMembers}
      loading={false}
    />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Loading">
  <AddMembersDialogStoryProvider open={false}>
    <ExistingMembersList
      slug="design-systems"
      circleName="🎛️ Design systems"
      existingMembers={[]}
      loading
    />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Empty">
  <AddMembersDialogStoryProvider>
    <ExistingMembersList
      slug="design-systems"
      circleName="🎛️ Design systems"
      existingMembers={[]}
      loading={false}
    />
  </AddMembersDialogStoryProvider>
</Story>
