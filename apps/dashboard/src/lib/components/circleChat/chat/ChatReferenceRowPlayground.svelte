<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatReferenceWhyState } from "./chatReferenceStoryFixtures";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatReferenceRowScene from "./ChatReferenceRowScene.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { chatReferenceWhyView } from "./chatReferenceStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    why?: ChatReferenceWhyState;
  }

  const { theme, why = "ready" }: Props = $props();

  const viewFor = (queryName: string | undefined) =>
    queryName === "referenceContexts.forMessage"
      ? chatReferenceWhyView(why)
      : { current: undefined, details: COMPLETE };
</script>

<ChatStoryProvider {theme} {viewFor} width="main">
  <ChatReferenceRowScene />
</ChatStoryProvider>
