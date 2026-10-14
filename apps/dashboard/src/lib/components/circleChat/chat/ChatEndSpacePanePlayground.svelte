<script lang="ts">
  import type { PaneStoryState } from "$lib/components/circleChat/pane/paneStoryViews";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
  import PaneStoryScene from "$lib/components/circleChat/pane/PaneStoryScene.svelte";
  import {
    BACKEND_SPECS,
    LONG_HISTORY,
    STORY_NOW,
    STORY_VIEWER,
  } from "$lib/components/circleChat/pane/paneStorySpecs";
  import {
    paneViewFor,
    STORY_TEAM,
    storyCards,
  } from "$lib/components/circleChat/pane/paneStoryViews";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import { memberIdOf, postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
  import ChatEndSpaceStoryTypers from "./ChatEndSpaceStoryTypers.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { TYPERS_MEMBERS_QUERY, typersMembersView } from "./typingStoryFixtures";

  interface Props {
    state?: PaneStoryState;
    typing?: boolean;
    typer?: "person" | "agent";
    theme?: StoryTheme;
  }

  const { state = "ready", typing = false, typer = "person", theme }: Props = $props();

  const CAST = [memberIdOf("mira"), memberIdOf("ada")];

  const cast = $derived(typer === "agent" ? [CIRCLE_AGENT_ACTOR_ID] : CAST);

  const paneView = $derived(paneViewFor({ state, cards: storyCards(BACKEND_SPECS) }));
</script>

<ChatStoryProvider
  viewFor={(queryName, args) =>
    queryName === TYPERS_MEMBERS_QUERY ? typersMembersView(args) : paneView(queryName, args)}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  <ChatEndSpaceStoryTypers {cast} initial={typing ? cast.slice(0, 1) : []}>
    <PaneStoryScene conversationId={postIdOf(LONG_HISTORY.key)} now={STORY_NOW}>
      <CircleChatViewSlot now={STORY_NOW} />
    </PaneStoryScene>
  </ChatEndSpaceStoryTypers>
</ChatStoryProvider>
