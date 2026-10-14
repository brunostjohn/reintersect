<script module lang="ts">
  import type { StoryCircleMember } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import {
    STORY_CIRCLE_MEMBERS,
    storyCircleMember,
    storyMember,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import AddMembersDialogStoryProvider from "./AddMembersDialogStoryProvider.svelte";
  import ExistingMembersList from "./ExistingMembersList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Existing members",
    component: ExistingMembersList,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

  const FIRST_NAMES = ["Ada", "Grace", "Alan", "Katherine", "Linus", "Margaret", "Radia", "Hedy"];

  const LAST_NAMES = ["Lovelace", "Hopper", "Turing", "Johnson", "Park", "Hamilton", "Perlman"];

  const roleAt = (index: number): StoryCircleMember["role"] => {
    if (index === 0) return "owner";
    if (index % 9 === 1) return "admin";

    return "member";
  };

  const manyMember = (index: number) =>
    storyCircleMember(
      storyMember({
        id: `member-many-${index}`,
        firstName: FIRST_NAMES[index % FIRST_NAMES.length] ?? "Ada",
        lastName: `${LAST_NAMES[index % LAST_NAMES.length] ?? "Lovelace"} ${index + 1}`,
        email: `many-${index}@northwind.studio`,
        joinedDaysAgo: 400 + index,
      }),
      roleAt(index),
      1 + index,
    );

  const MANY_CIRCLE_MEMBERS = Array.makeBy(500, manyMember);
</script>

<script lang="ts">
  let circleMembers = $state([...STORY_CIRCLE_MEMBERS]);
  let manyCircleMembers = $state(MANY_CIRCLE_MEMBERS);
</script>

<Story asChild name="Populated">
  <AddMembersDialogStoryProvider bind:circleMembers>
    <ExistingMembersList slug="design-systems" circleName="🎛️ Design systems" />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="500 members" exportName="FiveHundredMembers">
  <AddMembersDialogStoryProvider bind:circleMembers={manyCircleMembers}>
    <ExistingMembersList slug="design-systems" circleName="🎛️ Design systems" />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Phone 500 members" exportName="PhoneFiveHundredMembers" globals={PHONE}>
  <AddMembersDialogStoryProvider bind:circleMembers={manyCircleMembers}>
    <ExistingMembersList slug="design-systems" circleName="🎛️ Design systems" />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Loading">
  <AddMembersDialogStoryProvider state="loading">
    <ExistingMembersList slug="design-systems" circleName="🎛️ Design systems" />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Error">
  <AddMembersDialogStoryProvider state="error">
    <ExistingMembersList slug="design-systems" circleName="🎛️ Design systems" />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Empty">
  <AddMembersDialogStoryProvider state="empty">
    <ExistingMembersList slug="design-systems" circleName="🎛️ Design systems" />
  </AddMembersDialogStoryProvider>
</Story>
