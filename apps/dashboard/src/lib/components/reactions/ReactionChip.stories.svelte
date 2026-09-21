<script module lang="ts">
  import type { ReactionActor } from "$lib/components/reactions/reactionActors";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import ReactionChip from "./ReactionChip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Reactions/Reaction chip",
    component: ReactionChip,
  });

  const POPULATED_ACTOR: ReactionActor = {
    id: "reaction-austin",
    userId: "user-austin",
    memberId: "member-austin",
    firstName: "Austin",
    lastName: "Powers",
    user: {
      id: "user-austin",
      name: "Austin Powers",
      firstName: "Austin",
      lastName: "Powers",
      image: null,
    },
  };

  const CURRENT_USER_ACTOR: ReactionActor = {
    id: "reaction-story-user",
    userId: "user-story",
    memberId: "member-story",
    firstName: "Ada",
    lastName: "Lovelace",
    user: {
      id: "user-story",
      name: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      image: null,
    },
  };

  const MISSING_USER_ACTOR: ReactionActor = {
    id: "reaction-missing-user",
    userId: "user-missing",
    memberId: "member-missing",
    firstName: "Missing",
    lastName: "Joined User",
    user: null,
  };
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  let populatedActors = $state<ReactionActor[]>([POPULATED_ACTOR]);
  let reactedActors = $state<ReactionActor[]>([CURRENT_USER_ACTOR]);
  let emptyActors = $state<ReactionActor[]>([]);

  const addPopulatedReaction = () => {
    populatedActors = [...populatedActors, CURRENT_USER_ACTOR];
  };

  const removePopulatedReaction = () => {
    populatedActors = populatedActors.filter((actor) => actor.userId !== CURRENT_USER_ACTOR.userId);
  };

  const addReactedReaction = () => {
    reactedActors = [CURRENT_USER_ACTOR];
  };

  const removeReactedReaction = () => {
    reactedActors = [];
  };

  const addEmptyReaction = () => {
    emptyActors = [CURRENT_USER_ACTOR];
  };

  const removeEmptyReaction = () => {
    emptyActors = [];
  };

  setIsPhoneContext();
</script>

<Story asChild name="Populated">
  <AvatarDataStoryProvider>
    <ReactionChip
      actors={populatedActors}
      emoji="🎉"
      onReact={addPopulatedReaction}
      onUnreact={removePopulatedReaction}
    />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Reacted">
  <AvatarDataStoryProvider>
    <ReactionChip
      actors={reactedActors}
      emoji="💡"
      onReact={addReactedReaction}
      onUnreact={removeReactedReaction}
    />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Read only">
  <AvatarDataStoryProvider>
    <ReactionChip actors={[POPULATED_ACTOR]} emoji="👍" live={false} />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Missing joined user">
  <AvatarDataStoryProvider>
    <ReactionChip actors={[MISSING_USER_ACTOR]} emoji="👀" />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Empty">
  <AvatarDataStoryProvider>
    <ReactionChip
      actors={emptyActors}
      emoji="🎉"
      onReact={addEmptyReaction}
      onUnreact={removeEmptyReaction}
    />
  </AvatarDataStoryProvider>
</Story>
