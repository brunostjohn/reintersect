<script module lang="ts">
  import type { TeamReactionRow } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import TextReactionRowsStoryHarness from "./TextReactionRowsStoryHarness.svelte";
  import {
    POPULATED_REACTIONS,
    REINTERSECT_REACTIONS,
    SHIP_ANCHOR,
    STORY_VIEWER,
    storyReaction,
  } from "./textReactionStoryFixtures.ts";

  const WITHOUT_MINE = Array.filter(
    POPULATED_REACTIONS,
    ({ createdByTeamMember }) => createdByTeamMember?.member?.user?.id !== STORY_VIEWER.userId,
  );

  const MANY_REACTORS = Array.map(
    ["alex", "priya", "mateo", "june", "noah", "sam"] as const,
    (person, index) =>
      storyReaction({ id: `many-${index}`, person, emoji: "🚀", anchor: SHIP_ANCHOR }),
  );

  interface ConnectedReactionOptions {
    id: string;
    emoji: string;
    name: string;
    workspace: string;
    peerKind: "slack" | "reintersect";
  }

  const connectedReaction = ({
    id,
    emoji,
    name,
    workspace,
    peerKind,
  }: ConnectedReactionOptions): TeamReactionRow => ({
    id,
    emoji,
    anchor: SHIP_ANCHOR,
    actorId: `actor-${id}`,
    actor: {
      id: `actor-${id}`,
      kind: "external",
      displayName: name,
      avatarUrl: null,
      externalWorkspaceName: workspace,
      sourcePeer: { kind: peerKind, displayName: workspace, avatarUrl: null },
    },
  });

  const CONNECTED_REACTIONS: readonly TeamReactionRow[] = [
    connectedReaction({
      id: "jordan",
      emoji: "🚀",
      name: "Jordan Lee",
      workspace: "Acme",
      peerKind: "slack",
    }),
    storyReaction({ id: "connected-r1", person: "alex", emoji: "🚀", anchor: SHIP_ANCHOR }),
    connectedReaction({
      id: "dana",
      emoji: "🚀",
      name: "Dana Kim",
      workspace: "Rocicorp",
      peerKind: "reintersect",
    }),
    connectedReaction({
      id: "kofi",
      emoji: "👀",
      name: "Kofi Mensah",
      workspace: "Acme",
      peerKind: "slack",
    }),
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Reactions/Text reaction rows",
    component: TextReactionRowsStoryHarness,
    parameters: { layout: "centered" },
  });
</script>

<Story name="With my reaction" args={{ reactions: POPULATED_REACTIONS }} />

<Story name="Without my reaction" args={{ reactions: WITHOUT_MINE }} />

<Story name="Many reactors" args={{ reactions: MANY_REACTORS }} />

<Story name="With a Reintersect reaction" args={{ reactions: REINTERSECT_REACTIONS }} />

<Story name="With connected people" args={{ reactions: CONNECTED_REACTIONS }} />

<Story name="Static rows" args={{ reactions: POPULATED_REACTIONS, live: false }} />

<Story
  name="Guest rows"
  args={{ reactions: POPULATED_REACTIONS, live: false, presentation: "guest" }}
/>

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ reactions: POPULATED_REACTIONS }}
/>
