<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import ChatStoryRows from "$lib/components/circleChat/chat/ChatStoryRows.svelte";
  import { HINTS_SCENARIO } from "$lib/components/circleChat/chat/hintScenarioFixtures";
  import { replyHint } from "$lib/components/circleChat/rowMachine";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    theme?: StoryTheme;
    memberId?: string;
    unlinked?: boolean;
  }

  const { state = "populated", theme, memberId = "hint-story", unlinked = false }: Props = $props();

  const STATUS = { populated: "answered", error: "failed", empty: "none" } as const;
  const rows = $derived(
    HINTS_SCENARIO.rows.map((row) => {
      if (row.kind !== "message" || row.hint === null) return row;
      if (state === "loading") return { ...row, hint: replyHint(undefined) };

      return {
        ...row,
        hint: replyHint({
          ...row.hint,
          status: STATUS[state],
          citations: unlinked ? [] : row.hint.citations,
        }),
      };
    }),
  );
</script>

<ChatStoryProvider {theme} {memberId} width="main">
  <div class="mx-auto flex w-full max-w-3xl flex-col pb-6" data-chat-hint-state={state}>
    <ChatStoryRows {rows} starts={HINTS_SCENARIO.starts} />
  </div>
</ChatStoryProvider>
