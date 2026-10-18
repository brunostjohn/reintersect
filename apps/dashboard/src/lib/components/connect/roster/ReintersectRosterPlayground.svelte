<script lang="ts">
  import { Schema } from "effect";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ChatRosterSections from "./ChatRosterSections.svelte";
  import ReintersectRosterSidebar from "./ReintersectRosterSidebar.svelte";
  import {
    storyReintersectActors,
    storyReintersectConnection,
    storyReintersectList,
    storyReintersectPeer,
  } from "./reintersectRosterStoryFixtures";
  import { STORY_TEAM_ID } from "./rosterStoryFixtures";

  type StoryState =
    | "populated"
    | "empty"
    | "loading"
    | "error"
    | "cached"
    | "many"
    | "long-names"
    | "multiple-peers"
    | "peers-loading"
    | "peers-error"
    | "disconnected";

  interface Props {
    state?: StoryState;
    sidebar?: boolean;
  }

  const { state = "populated", sidebar = false }: Props = $props();

  const people = $derived(storyReintersectActors(state === "many" ? 3000 : 14));
  const actors = $derived.by(() => {
    if (state === "empty") return [];
    if (state !== "long-names") return people;

    return people.map((actor) => ({
      ...actor,
      displayName: `${actor.displayName} — Partner Success and Community Operations`,
    }));
  });
  const first = $derived(
    storyReintersectPeer(
      "peer-acme",
      state === "long-names" ? "Acme Robotics Worldwide Partner Community" : "Acme",
    ),
  );
  const second = storyReintersectPeer("peer-northwind", "Northwind");
  const peers = $derived(state === "multiple-peers" ? [first, second] : [first]);
  const own = $derived.by(() => {
    const connection = storyReintersectConnection(peers);

    if (state !== "disconnected") return connection;

    return { ...connection, status: "disconnected" };
  });
  const listState = $derived.by(() => {
    if (state === "loading" || state === "error" || state === "cached") return state;

    return "ready";
  });
  const firstList = $derived(storyReintersectList({ actors, state: listState }));
  const secondList = storyReintersectList({ actors: storyReintersectActors(4, "northwind") });

  const isSecond = Schema.is(Schema.Struct({ peerId: Schema.Literal(second.id) }));

  setStoryZero((queryName, args) => {
    if (queryName === "connect.forCircle") {
      if (state === "peers-loading") return { current: undefined, details: UNKNOWN };
      if (state === "peers-error") return { current: undefined, details: ERRORED };

      return { current: own, details: COMPLETE };
    }

    if (queryName?.startsWith("connect.reintersectRoster")) {
      return (isSecond(args) ? secondList : firstList)(queryName, args);
    }

    return { current: undefined, details: COMPLETE };
  });
</script>

<main class="min-h-screen bg-background px-4 py-8 text-foreground sm:px-10">
  {#if sidebar}
    <aside class="w-full sm:w-[260px]">
      <ReintersectRosterSidebar teamId={STORY_TEAM_ID} slug="acme-partners" />
    </aside>
  {:else}
    <div class="mx-auto w-full max-w-[624px]">
      <ChatRosterSections teamId={STORY_TEAM_ID} />
    </div>
  {/if}
</main>
