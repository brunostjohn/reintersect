<script lang="ts">
  import type { AppActionStoryState } from "$lib/components/circleChat/chat/chatAppActionStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PaneAppScene } from "./paneAppStoryFixtures";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import PaneStoryScene from "./PaneStoryScene.svelte";
  import { PANE_APP_POST_ID, paneAppViewFor } from "./paneAppStoryFixtures";
  import { STORY_NOW, STORY_VIEWER } from "./paneStorySpecs";
  import { STORY_TEAM } from "./paneStoryViews";

  interface Props {
    state?: AppActionStoryState;
    scene?: PaneAppScene;
    theme?: StoryTheme;
  }

  const { state = "populated", scene = "mix", theme }: Props = $props();

  const viewFor = $derived(paneAppViewFor(state, scene));
</script>

<ChatStoryProvider
  viewFor={(queryName, args) => viewFor(queryName, args)}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  <PaneStoryScene conversationId={PANE_APP_POST_ID} now={STORY_NOW}>
    <CircleChatViewSlot now={STORY_NOW} />
  </PaneStoryScene>
</ChatStoryProvider>
