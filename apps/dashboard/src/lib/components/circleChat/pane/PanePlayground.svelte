<script module lang="ts">
  import type { ConversationSpec } from "./paneStoryFixtures";
  import { Array } from "effect";
  import {
    AGREED_AGAIN,
    BACKEND_SPECS,
    DECIDED,
    DECIDED_LONG_AGO,
    DECIDED_THEN_DOING,
    DISCUSSING,
    LONG_HISTORY,
    STARTED_AS_POST,
    WAITING_FOR_ANSWER,
    WAITING_ON_YOU,
  } from "./paneStorySpecs";
  import { storyCards } from "./paneStoryViews";

  export type PaneStoryScenario =
    | "waitingOnYou"
    | "waitingForAnswer"
    | "discussing"
    | "agreedAgain"
    | "decided"
    | "decidedLongAgo"
    | "decidedThenDoing"
    | "longHistory"
    | "startedAsPost";

  const SCENARIOS: Record<PaneStoryScenario, ConversationSpec> = {
    waitingOnYou: WAITING_ON_YOU,
    waitingForAnswer: WAITING_FOR_ANSWER,
    discussing: DISCUSSING,
    agreedAgain: AGREED_AGAIN,
    decided: DECIDED,
    decidedLongAgo: DECIDED_LONG_AGO,
    decidedThenDoing: DECIDED_THEN_DOING,
    longHistory: LONG_HISTORY,
    startedAsPost: STARTED_AS_POST,
  };

  const cardsFor = (spec: ConversationSpec) =>
    storyCards(Array.map(BACKEND_SPECS, (each) => (each.key === spec.key ? spec : each)));
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PaneMemoTitles } from "./paneMemoStoryFixtures";
  import type { PaneStoryState } from "./paneStoryViews";
  import { untrack } from "svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    TYPERS_MEMBERS_QUERY,
    typersMembersView,
  } from "$lib/components/circleChat/chat/typingStoryFixtures";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import { chatStatusStoryPresence } from "$lib/components/memberStatus/chatStatusStoryFixtures";
  import { setPresenceContext } from "$lib/presence";
  import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
  import PaneStoryScene from "./PaneStoryScene.svelte";
  import { withPaneVoiceMemo } from "./paneMemoStoryFixtures";
  import { STORY_NOW, STORY_VIEWER } from "./paneStorySpecs";
  import { paneViewFor, STORY_TEAM } from "./paneStoryViews";

  interface Props {
    scenario?: PaneStoryScenario;
    state?: PaneStoryState;
    typers?: ReadonlyArray<string>;
    theme?: StoryTheme;
    closed?: boolean;
    memberStatuses?: boolean;
    memoTitles?: PaneMemoTitles;
  }

  const {
    scenario = "waitingOnYou",
    state = "ready",
    typers = [],
    theme,
    closed = false,
    memberStatuses = false,
    memoTitles,
  }: Props = $props();

  const spec = $derived(SCENARIOS[scenario]);
  const paneViews = $derived(paneViewFor({ state, cards: cardsFor(spec) }));
  const viewFor = $derived(
    memoTitles === undefined
      ? paneViews
      : withPaneVoiceMemo({ spec, titles: memoTitles, viewFor: paneViews }),
  );

  if (untrack(() => memberStatuses)) setPresenceContext(chatStatusStoryPresence());
</script>

<ChatStoryProvider
  viewFor={(queryName, args) =>
    queryName === TYPERS_MEMBERS_QUERY ? typersMembersView(args) : viewFor(queryName, args)}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {typers}
  {theme}
  width="main"
>
  <PaneStoryScene conversationId={closed ? undefined : postIdOf(spec.key)} now={STORY_NOW}>
    <CircleChatViewSlot now={STORY_NOW} />
  </PaneStoryScene>
</ChatStoryProvider>
