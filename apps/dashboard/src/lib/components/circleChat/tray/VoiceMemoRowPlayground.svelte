<script module lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { FilingState } from "$lib/components/circleChat/types";
  import type { VoiceMemoSource } from "./types";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    candidateView,
    STORY_FILED_POST_ID,
    STORY_MEMO_CROWD,
    STORY_MEMO_EXTERNAL_PROMISE,
    STORY_MEMO_FAILED,
    STORY_MEMO_FAILED_OTHER,
    STORY_MEMO_FIVE_VOICES,
    STORY_MEMO_FIVE_VOICES_OTHER,
    STORY_MEMO_LONG,
    STORY_MEMO_LONG_HEADLINE,
    STORY_MEMO_MERGED_VOICES,
    STORY_MEMO_NO_SPEECH,
    STORY_MEMO_PENDING,
    STORY_MEMO_PROBABLE,
    STORY_MEMO_SINGLE,
    STORY_MEMO_SUGGESTED,
    STORY_MEMO_THREE_VOICES,
    STORY_MEMO_THREE_VOICES_OTHER,
    STORY_MEMO_TRANSCRIBING,
  } from "./voiceMemoStoryFixtures";

  export type VoiceMemoStoryState =
    | "loading"
    | "error"
    | "noRow"
    | "pending"
    | "arrives"
    | "transcribing"
    | "single"
    | "threeVoices"
    | "threeVoicesOther"
    | "fiveVoices"
    | "fiveVoicesOther"
    | "crowd"
    | "externalPromise"
    | "probable"
    | "mergedVoices"
    | "suggested"
    | "failed"
    | "failedOther"
    | "long"
    | "longHeadline"
    | "noSpeech";

  const MEMOS: Partial<Record<VoiceMemoStoryState, VoiceMemoSource>> = {
    pending: STORY_MEMO_PENDING,
    transcribing: STORY_MEMO_TRANSCRIBING,
    single: STORY_MEMO_SINGLE,
    threeVoices: STORY_MEMO_THREE_VOICES,
    threeVoicesOther: STORY_MEMO_THREE_VOICES_OTHER,
    fiveVoices: STORY_MEMO_FIVE_VOICES,
    fiveVoicesOther: STORY_MEMO_FIVE_VOICES_OTHER,
    crowd: STORY_MEMO_CROWD,
    externalPromise: STORY_MEMO_EXTERNAL_PROMISE,
    probable: STORY_MEMO_PROBABLE,
    mergedVoices: STORY_MEMO_MERGED_VOICES,
    suggested: STORY_MEMO_SUGGESTED,
    failed: STORY_MEMO_FAILED,
    failedOther: STORY_MEMO_FAILED_OTHER,
    long: STORY_MEMO_LONG,
    longHeadline: STORY_MEMO_LONG_HEADLINE,
    noSpeech: STORY_MEMO_NO_SPEECH,
  };

  const ARRIVAL_MS = 1600;

  export type VoiceDoItStoryState = "noModel" | "ready" | "pending" | "started" | "failed";

  const QUERIED_SCENARIOS: ReadonlySet<VoiceMemoStoryState> = new Set(["loading", "error"]);

  const FILED: FilingState = {
    kind: "filed",
    conversationId: STORY_FILED_POST_ID,
    provisional: false,
  };
</script>

<script lang="ts">
  import type { ChatStoryMutate } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { onMount } from "svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import VoiceMemoModelSeed from "./VoiceMemoModelSeed.svelte";
  import VoiceMemoRow from "./VoiceMemoRow.svelte";
  import {
    STORY_AUDIO_SRC,
    STORY_DO_IT_PROVIDERS,
    STORY_MEMO_TOPICS,
    STORY_MESSAGE_ID,
    STORY_SENDER_MEMBER_ID,
    storyVoiceAttrs,
  } from "./voiceMemoStoryFixtures";

  interface Props {
    scenario?: VoiceMemoStoryState;
    doIt?: VoiceDoItStoryState;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { scenario = "threeVoices", doIt = "noModel", theme, width = "column" }: Props = $props();

  let arrived = $state(false);

  const arriving = $derived(arrived ? STORY_MEMO_THREE_VOICES : STORY_MEMO_PENDING);
  const memo = $derived(scenario === "arrives" ? arriving : MEMOS[scenario]);
  const preloaded = $derived(QUERIED_SCENARIOS.has(scenario) ? undefined : (memo ?? null));
  const attrs = $derived(storyVoiceAttrs(memo?.durationMs ?? 34_000));

  const memoView = (): StoryZeroView => {
    if (scenario === "loading") return { current: [], details: UNKNOWN };
    if (scenario === "error") return { current: [], details: ERRORED };

    return { current: memo === undefined ? [] : [memo], details: COMPLETE };
  };

  const viewFor = (queryName: string | undefined): StoryZeroView => {
    if (queryName === "voice.memoForMessage") return memoView();
    if (queryName === "ai.modelProviders" && doIt !== "noModel") {
      return { current: STORY_DO_IT_PROVIDERS, details: COMPLETE };
    }

    return candidateView(queryName) ?? { current: undefined, details: COMPLETE };
  };

  onMount(() => {
    const timer = setTimeout(() => (arrived = true), ARRIVAL_MS);

    return () => clearTimeout(timer);
  });

  const mutate: ChatStoryMutate = () => {
    if (doIt === "pending") return new Promise(() => undefined);
    if (doIt === "failed") return Promise.reject(new Error("The sync connection dropped"));

    return Promise.resolve();
  };
</script>

{#snippet row()}
  <div class="px-4 py-6">
    <VoiceMemoRow
      {attrs}
      memo={preloaded}
      row={{ messageId: STORY_MESSAGE_ID, filing: FILED, memoTopics: STORY_MEMO_TOPICS }}
      src={STORY_AUDIO_SRC}
    />
  </div>
{/snippet}

<ChatStoryProvider {viewFor} {mutate} {theme} {width} memberId={STORY_SENDER_MEMBER_ID}>
  {#if doIt === "noModel"}
    {@render row()}
  {:else}
    <VoiceMemoModelSeed>{@render row()}</VoiceMemoModelSeed>
  {/if}
</ChatStoryProvider>
