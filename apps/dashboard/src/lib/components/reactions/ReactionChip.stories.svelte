<script module lang="ts">
  import type {
    ReactionActor,
    ReactionActorUser,
    ReactionGroup,
  } from "$lib/components/reactions/reactionActors";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import ReactionChip from "./ReactionChip.svelte";
  import ReactionChipStoryHarness from "./ReactionChipStoryHarness.svelte";

  const storyUser = (key: string, firstName: string, lastName: string): ReactionActorUser => ({
    id: `user-${key}`,
    name: `${firstName} ${lastName}`,
    firstName,
    lastName,
    image: null,
  });

  const storyActor = (key: string, firstName: string, lastName: string): ReactionActor => {
    const user = storyUser(key, firstName, lastName);

    return {
      id: `reaction-${key}`,
      userId: user.id,
      memberId: `member-${key}`,
      firstName,
      lastName,
      user,
    };
  };

  const VIEWER = storyActor("viewer", "Sam", "Rivera");
  const ALEX = storyActor("alex", "Alex", "Morgan");
  const PRIYA = storyActor("priya", "Priya", "Shah");
  const MATEO = storyActor("mateo", "Mateo", "Lopez");
  const JUNE = storyActor("june", "June", "Park");
  const NOAH = storyActor("noah", "Noah", "Williams");
  const LENA = storyActor("lena", "Lena", "Fischer");
  const OMAR = storyActor("omar", "Omar", "Hassan");

  const HIGH_COUNT_ACTORS: ReactionActor[] = Array.from({ length: 128 }, (_, index) => {
    const key = `teammate-${index + 1}`;

    return storyActor(key, "Teammate", `${index + 1}`);
  });

  const GROUPS: ReactionGroup[] = [
    { emoji: "❌", actors: [VIEWER, ALEX] },
    { emoji: "👍", actors: [VIEWER, PRIYA] },
    { emoji: "🔥", actors: [VIEWER, ALEX, PRIYA] },
    { emoji: "👏", actors: [ALEX] },
    { emoji: "🦎", actors: [VIEWER, PRIYA] },
    { emoji: "✨", actors: [ALEX, PRIYA, MATEO, JUNE] },
    { emoji: "😂", actors: HIGH_COUNT_ACTORS },
    { emoji: "💖", actors: [VIEWER, JUNE, LENA] },
    { emoji: "🚀", actors: [MATEO, NOAH] },
    { emoji: "🤝", actors: [PRIYA, LENA, OMAR] },
    { emoji: "custom:emoji-1", actors: [VIEWER, ALEX] },
    { emoji: "custom:emoji-2", actors: [PRIYA] },
    { emoji: "custom:emoji-removed", actors: [MATEO] },
    { emoji: "custom:emoji-unknown", actors: [JUNE] },
  ];

  const MISSING_USER_ACTOR: ReactionActor = {
    id: "reaction-missing-user",
    userId: "user-missing",
    memberId: "member-missing",
    firstName: "Missing",
    lastName: "Joined User",
    user: null,
  };

  const { Story } = defineMeta({
    title: "Dashboard/Reactions/Reaction chip",
    component: ReactionChipStoryHarness,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Interactive groups" args={{ groups: GROUPS }} />

<Story name="Read-only groups" args={{ groups: GROUPS, readOnly: true }} />

<Story name="Empty" args={{ groups: [] }} />

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ groups: GROUPS }}
/>

<Story name="Dark mode" parameters={{ darkMode: { current: "dark" } }} args={{ groups: GROUPS }} />

<Story asChild name="Missing joined user">
  <AvatarDataStoryProvider>
    <ReactionChip actors={[MISSING_USER_ACTOR]} emoji="👀" />
  </AvatarDataStoryProvider>
</Story>
