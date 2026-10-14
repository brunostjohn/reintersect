<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
  import { untrack } from "svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import DmChat from "$lib/components/dms/DmChat.svelte";
  import {
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_VIEWER,
    dmStoryMessage,
    dmViewFor,
  } from "$lib/components/dms/dmStoryFixtures";

  const MINUTE_MS = 60_000;

  const ASKED_ID = "dm-asked";

  interface Props {
    emojis?: ReadonlyArray<string>;
    sharedChip?: boolean;
    byViewer?: boolean;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    emojis = ["👍"],
    sharedChip = false,
    byViewer = true,
    theme,
    width = "main",
  }: Props = $props();

  let kept = $state(untrack(() => emojis));

  const asker = $derived(byViewer ? DM_STORY_VIEWER : DM_STORY_PARTNER);
  const other = $derived(byViewer ? DM_STORY_PARTNER : DM_STORY_VIEWER);
  const messages = $derived([
    dmStoryMessage({
      id: "dm-venue",
      from: other,
      at: DM_STORY_NOW - 9 * MINUTE_MS,
      text: "The venue holds the terrace until Friday.",
    }),
    {
      ...dmStoryMessage({
        id: ASKED_ID,
        from: asker,
        at: DM_STORY_NOW - 6 * MINUTE_MS,
        text: "@Reintersect thanks, that settles it.",
        reactions: sharedChip ? [{ emoji: "👍", by: other }] : [],
      }),
      agentReactions: kept.map((emoji) => ({
        id: `${ASKED_ID}-agent-${emoji}`,
        emoji,
        actorId: CIRCLE_AGENT_ACTOR_ID,
      })),
    },
  ]);
  const viewFor = $derived(dmViewFor({ state: "populated", messages }));

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "messageReaction.deleteAgent") {
      const removed = (args as { emoji: string }).emoji;

      kept = kept.filter((emoji) => emoji !== removed);
    }

    return Promise.resolve();
  };
</script>

<ChatStoryProvider
  viewFor={(queryName, args) => viewFor(queryName, args)}
  {mutate}
  memberId={DM_STORY_VIEWER.id}
  composer
  {theme}
  {width}
>
  <div
    class="h-[60vh] min-h-[420px] overflow-hidden rounded-lg border border-border/70"
    data-chat-agent-reaction-story=""
  >
    <DmChat partnerId={DM_STORY_PARTNER.id} now={DM_STORY_NOW} extras={false} />
  </div>
</ChatStoryProvider>
