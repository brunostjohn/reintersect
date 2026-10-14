<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { DmStoryState } from "$lib/components/dms/dmStoryFixtures";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import DmChat from "$lib/components/dms/DmChat.svelte";
  import {
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_THREAD,
    DM_STORY_VIEWER,
    dmViewFor,
  } from "$lib/components/dms/dmStoryFixtures";
  import ChatEndSpaceStoryTypers from "./ChatEndSpaceStoryTypers.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { TYPERS_MEMBERS_QUERY } from "./typingStoryFixtures";

  interface Props {
    state?: DmStoryState;
    typing?: boolean;
    typer?: "partner" | "agent";
    theme?: StoryTheme;
  }

  const { state = "populated", typing = false, typer = "partner", theme }: Props = $props();

  const TYPER_IDS = { partner: DM_STORY_PARTNER.id, agent: CIRCLE_AGENT_ACTOR_ID };

  const cast = $derived([TYPER_IDS[typer]]);

  const dmView = $derived(dmViewFor({ state, messages: DM_STORY_THREAD }));
</script>

<ChatStoryProvider
  viewFor={(queryName, args) =>
    queryName === TYPERS_MEMBERS_QUERY
      ? { current: [DM_STORY_PARTNER], details: COMPLETE }
      : dmView(queryName, args)}
  memberId={DM_STORY_VIEWER.id}
  composer
  {theme}
  width="main"
>
  <ChatEndSpaceStoryTypers {cast} initial={typing ? cast : []}>
    <div
      class="h-[80vh] min-h-[520px] overflow-hidden rounded-lg border border-border/70"
      data-chat-end-space-story=""
    >
      <DmChat partnerId={DM_STORY_PARTNER.id} now={DM_STORY_NOW} />
    </div>
  </ChatEndSpaceStoryTypers>
</ChatStoryProvider>
