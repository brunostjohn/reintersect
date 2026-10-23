<script module lang="ts">
  const JUMP_BAND_PX = 40;
  const COMPOSER_TOP_PADDING_PX = 8;
  const COMPOSER_CORNER_OVERLAP_PX = 32;
  const COMPOSER_FADE_BAND_PX = 80;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatStructure } from "$lib/components/circleChat/chat/chatStructure";
  import type { ChatRow } from "$lib/components/circleChat/types";
  import { ScrollButton } from "@reintersect/ui";
  import CircleChatList, {
    JUMP_BUTTON_CLASS,
  } from "$lib/components/circleChat/chat/CircleChatList.svelte";
  import CircleRecentConversations from "$lib/components/circleChat/chat/CircleRecentConversations.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import CircleChatComposer from "$lib/components/circleChat/composer/CircleChatComposer.svelte";
  import { provideConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import AgreedNudgeCard from "$lib/components/circleChat/machine/AgreedNudgeCard.svelte";
  import LoopStrip from "$lib/components/circleChat/machine/LoopStrip.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useCircle } from "$lib/hooks";

  interface Props {
    now?: number;
    structure?: ChatStructure;
    annotate?: Snippet<[ChatRow]>;
    composerAutofocus?: boolean;
  }

  const { now, structure, annotate, composerAutofocus }: Props = $props();

  const interaction = useChatInteraction();
  const circleState = useCircle(() => interaction.teamSlug);
  const circleWritable = useCircleWritable();

  provideConversationCorrections(() => interaction.teamId);

  const circle = $derived(circleState.circle);
  const composerShown = $derived(circle?.external === false || circleWritable.current);

  let composerHeight = $state(0);
  let list = $state<ReturnType<typeof CircleChatList> | null>(null);
  let composer = $state<ReturnType<typeof CircleChatComposer>>();

  const awayFromLatest = $derived(list?.isAwayFromLatest() ?? false);

  export const focusComposer = () => composer?.focus();
</script>

{#if interaction.teamId}
  <section
    class="@container/chat-rail relative isolate flex h-full min-h-0 w-full flex-col"
    data-circle-chat-view="chat"
  >
    <LoopStrip teamId={interaction.teamId} />

    <div class="relative min-h-0 flex-1 @[40rem]/chat-rail:pl-12 [@media(pointer:coarse)]:pl-0">
      <div
        class="absolute left-0 z-30 hidden -translate-y-1/2 @[40rem]/chat-rail:block [@media(pointer:coarse)]:hidden"
        style:top={`calc((100% - ${composerHeight + JUMP_BAND_PX}px) / 2)`}
      >
        <CircleRecentConversations teamId={interaction.teamId} teamSlug={interaction.teamSlug} />
      </div>
      <CircleChatList
        bind:this={list}
        teamId={interaction.teamId}
        teamSlug={interaction.teamSlug}
        endInset={composerHeight + JUMP_BAND_PX}
        fadeInset={Math.max(0, composerHeight - COMPOSER_TOP_PADDING_PX - COMPOSER_CORNER_OVERLAP_PX)}
        fadeBand={COMPOSER_FADE_BAND_PX}
        jumpButton={false}
        {now}
        {structure}
        {annotate}
      />

      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 z-20 @[40rem]/chat-rail:left-12 [@media(pointer:coarse)]:left-0 flex flex-col"
        data-circle-chat-composer-overlay=""
      >
        <div class="flex shrink-0 items-center justify-center" style:height="{JUMP_BAND_PX}px">
          <span class={awayFromLatest ? "pointer-events-auto" : undefined}>
            <ScrollButton
              awayFromBottom={awayFromLatest}
              onclick={() => list?.returnToLatest()}
              class={JUMP_BUTTON_CLASS}
            />
          </span>
        </div>

        <div bind:clientHeight={composerHeight}>
          <div class="pointer-events-auto mx-auto w-full max-w-3xl">
            <AgreedNudgeCard teamId={interaction.teamId} />
            {#if composerShown}
              <CircleChatComposer
                bind:this={composer}
                teamId={interaction.teamId}
                circleName={circle?.name}
                circleEmoji={circle?.emoji ?? null}
                replyTarget={interaction.replyTarget}
                onclearreply={interaction.clearReply}
                oneditlast={interaction.editLastOwnMessage}
                bindInsert={interaction.bindComposer}
                autofocus={composerAutofocus}
              />
            {/if}
          </div>
        </div>
      </div>
    </div>
  </section>
{/if}
