<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatScenarioName } from "./chatScenarioFixtures";
  import type { ChatStructure } from "./chatStructure";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { chatStatusStoryPresence } from "$lib/components/memberStatus/chatStatusStoryFixtures";
  import { setPresenceContext } from "$lib/presence";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import ChatStoryRows from "./ChatStoryRows.svelte";
  import CircleChatEntry from "./CircleChatEntry.svelte";
  import { CHAT_SCENARIOS } from "./chatScenarioFixtures";
  import { replyTarget } from "./chatStoryFixtures";

  interface Props {
    scenario?: ChatScenarioName;
    theme?: StoryTheme;
    width?: StoryWidth;
    structure?: ChatStructure;
    initialFocus?: string | null;
    editingId?: string | null;
    replyingId?: string | null;
    loading?: boolean;
    memberStatuses?: boolean;
  }

  const {
    scenario = "conversation",
    theme,
    width = "main",
    structure = "inline",
    initialFocus = null,
    editingId = null,
    replyingId = null,
    loading = false,
    memberStatuses = false,
  }: Props = $props();

  const story = $derived(CHAT_SCENARIOS[scenario]);

  const messageOf = (id: string | null) =>
    story.rows.find((row) => row.kind === "message" && row.messageId === id);

  const editing = untrack(() => messageOf(editingId));
  if (editing?.kind === "message" && editing.content) {
    editDrafts.start(commentEditKey(editing.messageId), editing.content);
  }

  const replying = untrack(() => messageOf(replyingId));
  const initialReply = replying?.kind === "message" ? replyTarget(replying) : null;

  if (untrack(() => memberStatuses)) setPresenceContext(chatStatusStoryPresence());
</script>

<ChatStoryProvider {theme} {width} {initialFocus} {initialReply} dismissOnEscape>
  <div class="mx-auto flex w-full max-w-3xl flex-col pb-6" data-chat-story-rows="">
    {#if loading}
      {#each Array.range(1, 4) as index (index)}
        <CircleChatEntry row={null} previous={null} mark="none" />
      {/each}
    {:else}
      <ChatStoryRows
        rows={story.rows}
        starts={story.starts}
        unreadKey={story.unreadKey}
        {structure}
      />
    {/if}
  </div>
</ChatStoryProvider>
