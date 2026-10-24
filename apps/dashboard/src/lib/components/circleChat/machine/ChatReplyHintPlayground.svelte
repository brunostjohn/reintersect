<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatReplyHint } from "$lib/components/circleChat/types";
  import { Array } from "effect";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import ChatStoryRows from "$lib/components/circleChat/chat/ChatStoryRows.svelte";
  import { HINTS_SCENARIO } from "$lib/components/circleChat/chat/hintScenarioFixtures";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    messages?: "readable" | "unreadable";
    theme?: StoryTheme;
    memberId?: string;
    unlinked?: boolean;
  }

  const {
    state = "populated",
    messages = "readable",
    theme,
    memberId = "hint-story",
    unlinked = false,
  }: Props = $props();

  const unreadable = (hint: ChatReplyHint) =>
    new Map(
      Array.map(Array.fromIterable(hint.messages.keys()), (memoryId) => [memoryId, null] as const),
    );

  const shown = (hint: ChatReplyHint): ChatReplyHint => ({
    ...hint,
    citations: unlinked ? [] : hint.citations,
    messages: messages === "readable" ? hint.messages : unreadable(hint),
  });

  const rows = $derived(
    HINTS_SCENARIO.rows.map((row) =>
      row.kind !== "message" || row.hint === null
        ? row
        : { ...row, hint: state === "populated" ? shown(row.hint) : null },
    ),
  );
</script>

<ChatStoryProvider {theme} {memberId} width="main">
  <div
    class="mx-auto flex w-full max-w-3xl flex-col pb-6"
    data-chat-hint-state={state}
    data-chat-hint-messages={messages}
  >
    <ChatStoryRows {rows} starts={HINTS_SCENARIO.starts} />
  </div>
</ChatStoryProvider>
