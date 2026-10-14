<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { Option, Schema } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    STREAM_STORY_NOW,
    STREAM_STORY_TEAM,
    STREAM_STORY_VIEWER,
  } from "$lib/components/circleChat/chat/streamStoryFixtures";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import { machineChatView } from "./chatViewStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    width?: "main" | "narrow";
  }

  const { theme, width = "main" }: Props = $props();

  const PostArgs = Schema.Struct({ postId: Schema.String });

  const hidden = new SvelteSet<string>();
  const viewFor = machineChatView(hidden);

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    const dismissed = Schema.decodeUnknownOption(PostArgs)(args);

    if (mutatorName === "circleChat.dismissAgreed" && Option.isSome(dismissed)) {
      hidden.add(dismissed.value.postId);
    }

    return Promise.resolve();
  };
</script>

<ChatStoryProvider
  {viewFor}
  {mutate}
  memberId={STREAM_STORY_VIEWER}
  team={STREAM_STORY_TEAM}
  composer
  {theme}
  {width}
>
  <div
    class="h-[80vh] min-h-[560px] overflow-hidden rounded-lg border border-border/70"
    data-machine-chat-story=""
  >
    <CircleChatViewSlot now={STREAM_STORY_NOW} />
  </div>
</ChatStoryProvider>
