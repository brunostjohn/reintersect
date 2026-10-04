<script module lang="ts">
  import type {
    ReactionActor,
    ReactionActorUser,
    ReactionGroup,
  } from "$lib/components/reactions/reactionActors";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReactionChipStoryHarness from "./ReactionChipStoryHarness.svelte";
  import { teamReactionActor } from "./reactionActors";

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
      anchorKeys: [],
      hasWholeReaction: true,
    };
  };

  const textActor = (actor: ReactionActor, anchorKeys: readonly string[]): ReactionActor => ({
    ...actor,
    anchorKeys,
    hasWholeReaction: false,
  });

  const HIGHLIGHT_KEY = "0:ship it";
  const CHANGED_KEY = "42:by Friday";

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
    anchorKeys: [],
    hasWholeReaction: true,
  };

  const MISSING_USER_GROUPS: ReactionGroup[] = [{ emoji: "👀", actors: [MISSING_USER_ACTOR] }];

  const SLACK_REACTOR = teamReactionActor({
    id: "reaction-jordan",
    emoji: "👍",
    actorId: "actor-jordan",
    actor: {
      id: "actor-jordan",
      kind: "external",
      displayName: "Jordan Lee",
      avatarUrl: null,
      externalWorkspaceName: "Acme",
      sourcePeer: { kind: "slack", displayName: "Acme", avatarUrl: null },
    },
  });

  const SLACK_REACTOR_TWO = teamReactionActor({
    id: "reaction-kofi",
    emoji: "🎉",
    actorId: "actor-kofi",
    actor: {
      id: "actor-kofi",
      kind: "external",
      displayName: "Kofi Mensah",
      avatarUrl: null,
      externalWorkspaceName: "Acme",
      sourcePeer: { kind: "slack", displayName: "Acme", avatarUrl: null },
    },
  });

  const PEER_REACTOR = teamReactionActor({
    id: "reaction-dana",
    emoji: "👍",
    actorId: "actor-dana",
    actor: {
      id: "actor-dana",
      kind: "external",
      displayName: "Dana Kim",
      avatarUrl: null,
      externalWorkspaceName: "Rocicorp",
      sourcePeer: { kind: "reintersect", displayName: "Rocicorp", avatarUrl: null },
    },
  });

  const CONNECTED_GROUPS: ReactionGroup[] = [
    { emoji: "👍", actors: [VIEWER, SLACK_REACTOR, PEER_REACTOR] },
    { emoji: "🎉", actors: [SLACK_REACTOR_TWO] },
    { emoji: "🔥", actors: [ALEX, PEER_REACTOR, PRIYA] },
    { emoji: "👀", actors: [SLACK_REACTOR, SLACK_REACTOR_TWO] },
  ];

  const HIGHLIGHTED_TEXT_GROUPS: ReactionGroup[] = [
    { emoji: "👍", actors: [VIEWER, textActor(ALEX, [HIGHLIGHT_KEY]), PRIYA] },
  ];

  const CHANGED_TEXT_GROUPS: ReactionGroup[] = [
    { emoji: "👀", actors: [textActor(MATEO, [CHANGED_KEY]), JUNE] },
  ];

  const MIXED_TEXT_GROUPS: ReactionGroup[] = [
    {
      emoji: "🔥",
      actors: [
        textActor(ALEX, [HIGHLIGHT_KEY]),
        textActor(MATEO, [CHANGED_KEY]),
        textActor(NOAH, [HIGHLIGHT_KEY, CHANGED_KEY]),
        LENA,
      ],
    },
  ];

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

<Story name="On highlighted text" args={{ groups: HIGHLIGHTED_TEXT_GROUPS }} />

<Story
  name="On text that has changed"
  args={{ groups: CHANGED_TEXT_GROUPS, orphanedKeys: [CHANGED_KEY] }}
/>

<Story
  name="Mixed text reactions"
  args={{ groups: MIXED_TEXT_GROUPS, orphanedKeys: [CHANGED_KEY] }}
/>

<Story name="Missing joined user" args={{ groups: MISSING_USER_GROUPS }} />

<Story name="Connected people" args={{ groups: CONNECTED_GROUPS }} />

<Story name="Connected people read-only" args={{ groups: CONNECTED_GROUPS, readOnly: true }} />

<Story
  name="Connected people light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ groups: CONNECTED_GROUPS }}
/>
