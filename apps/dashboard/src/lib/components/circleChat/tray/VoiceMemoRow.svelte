<script module lang="ts">
  import type { FilingState } from "$lib/components/circleChat/types";

  const TRANSCRIPT_PREVIEW_LINES = 6;

  const filedConversationId = (filing: FilingState) =>
    "conversationId" in filing ? filing.conversationId : null;
</script>

<script lang="ts">
  import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import type { WhosThisScope } from "$lib/components/persons/types";
  import type { VoiceMemoSource } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn, syncShimmerPhase } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import VoiceMemoItems from "./VoiceMemoItems.svelte";
  import VoiceMemoPlayer from "./VoiceMemoPlayer.svelte";
  import VoiceMemoSpeakers from "./VoiceMemoSpeakers.svelte";
  import VoiceMemoTopics from "./VoiceMemoTopics.svelte";
  import VoiceMemoTranscriptPreview from "./VoiceMemoTranscriptPreview.svelte";
  import VoiceMemoTranscriptSheet from "./VoiceMemoTranscriptSheet.svelte";
  import { VoiceMemoPlayback } from "./voiceMemoPlayback.svelte";
  import { voiceMemoView } from "./voiceMemoView";

  interface Props {
    attrs: VoiceMemoAttrs;
    memo?: VoiceMemoSource | null;
    row: Pick<ChatMessageRow, "messageId" | "filing" | "memoTopics">;
    src?: string;
    class?: string;
  }

  const { attrs, memo: preloaded, row, src, class: className }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const { surface } = interaction;

  let transcriptOpen = $state(false);
  let sheetOpen = $state(false);
  let sheetMounted = $state(false);

  const reading = $derived(preloaded === undefined || sheetOpen);
  const messageQuery = useZeroQuery(() =>
    reading && surface.kind !== "direct"
      ? queries.voice.memoForMessage({ commentId: row.messageId })
      : undefined,
  );
  const directQuery = useZeroQuery(() =>
    reading && surface.kind === "direct"
      ? queries.voice.memoForDirectMessage({ memberChatMessageId: row.messageId })
      : undefined,
  );
  const query = $derived(surface.kind === "direct" ? directQuery : messageQuery);
  const retry = useZeroMutation(() => ({
    mutator: mutators.voice.retryTranscription,
    errorMessage: m.voice_memos_retry_failed(),
  }));
  const playback = new VoiceMemoPlayback({
    memberId: () => auth.memberId,
    durationMs: () => attrs.durationMs,
  });

  const queried = $derived(query.current?.find(({ fileUploadId }) => fileUploadId === attrs.id));
  const memo = $derived(queried ?? preloaded ?? undefined);
  const filedPostId = $derived(filedConversationId(row.filing));
  const view = $derived(voiceMemoView({ memo, filedPostId, topicTitles: row.memoTopics }));
  const failedToLoad = $derived(query.error !== undefined && memo === undefined);
  const sentByViewer = $derived(view.senderMemberId === auth.memberId);
  const retryMemoId = $derived(sentByViewer ? view.memoId : null);
  const preview = $derived(Array.take(view.lines, TRANSCRIPT_PREVIEW_LINES));
  const gistFolds = $derived(view.gist !== null && view.lines.length > 0);
  const audience = $derived.by((): WhosThisScope => {
    const typing = surface.typingScope;

    if (surface.kind === "direct" && typing.kind === "message") {
      return { kind: "direct", memberIds: [auth.memberId, typing.memberId] };
    }

    return { kind: "circle", teamId: interaction.teamId, teamSlug: interaction.teamSlug };
  });

  const seek = (ms: number) => playback.seek(ms, { play: true });

  const retryTranscription = (memoId: string) => void retry.mutate({ memoId });

  const openSheet = () => {
    sheetMounted = true;
    sheetOpen = true;
  };
</script>

{#snippet tryAgain(onclick: () => void)}
  <button
    type="button"
    class="-mr-1 inline-flex h-6 shrink-0 items-center rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    {onclick}
  >
    {m.common_actions_try_again()}
  </button>
{/snippet}

<div
  class={cn("@container/memo flex w-full max-w-md flex-col", className)}
  data-voice-memo={attrs.id}
>
  <VoiceMemoPlayer {attrs} {playback} {src} />

  <Collapsible.Root bind:open={transcriptOpen} class="pt-3">
    <div class="min-h-6">
      {#if failedToLoad}
        <div class="flex h-6 min-w-0 items-center gap-2 text-[13px] leading-5">
          <span class="min-w-0 flex-1 truncate text-muted-foreground">
            {m.voice_memos_load_failed()}
          </span>
          {@render tryAgain(() => query.refetch())}
        </div>
      {:else if view.phase === "pending"}
        <div class="flex h-6 min-w-0 items-center">
          <span
            class="voice-memo-pending shimmer-block h-2.5 w-44 max-w-full rounded-full bg-muted"
            aria-hidden="true"
            {@attach syncShimmerPhase}
          ></span>
          <span class="sr-only" role="status">{m.voice_memos_transcribing()}</span>
        </div>
      {:else if view.phase === "failed"}
        <div class="flex h-6 min-w-0 items-center gap-2 text-[13px] leading-5">
          <span class="min-w-0 flex-1 truncate text-muted-foreground">
            {m.voice_memos_failed()}
          </span>
          {#if retryMemoId !== null}
            {@const memoId = retryMemoId}
            {@render tryAgain(() => retryTranscription(memoId))}
          {/if}
        </div>
      {:else}
        <div class="flex min-w-0 flex-col" in:reveal data-voice-memo-summary="">
          <MachineText
            wrap
            class="flex flex-col gap-0.5 text-[13px] leading-5 [overflow-wrap:anywhere]"
          >
            <span class="font-medium">{view.headline ?? m.voice_memos_no_speech()}</span>
            {#if view.gist !== null}
              <span class={gistFolds ? "hidden @[26rem]/memo:block" : undefined}>{view.gist}</span>
            {/if}
          </MachineText>

          {#if view.showSpeakers || view.lines.length > 0}
            <div class="flex min-w-0 items-start gap-3 pt-3" data-voice-memo-meta="">
              {#if view.lines.length > 0}
                <Collapsible.Trigger
                  class="group/transcript -ml-1.5 inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {m.voice_memos_transcript()}
                  <ChevronDown
                    class="size-3.5 transition-transform group-data-[state=open]/transcript:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </Collapsible.Trigger>
              {/if}

              {#if view.showSpeakers}
                <VoiceMemoSpeakers
                  speakers={view.speakers}
                  memoId={view.memoId}
                  {audience}
                  canLabel={sentByViewer}
                  class="ml-auto justify-end"
                />
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <Collapsible.Content
      class="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none"
    >
      <VoiceMemoTranscriptPreview
        gist={gistFolds ? view.gist : null}
        lines={preview}
        more={view.lines.length > TRANSCRIPT_PREVIEW_LINES}
        {audience}
        onseek={seek}
        onopen={openSheet}
      />
    </Collapsible.Content>
  </Collapsible.Root>

  {#if view.items.length > 0}
    <div in:reveal>
      <VoiceMemoItems
        items={view.items}
        memoId={view.memoId}
        postId={surface.kind === "circle" ? filedPostId : null}
        teamId={interaction.teamId}
        {audience}
        onseek={seek}
        class="pt-3"
      />
    </div>
  {/if}

  {#if view.topics.length > 0}
    <div in:reveal>
      <VoiceMemoTopics topics={view.topics} class="pt-3" />
    </div>
  {/if}
</div>

{#if sheetMounted}
  <VoiceMemoTranscriptSheet
    open={sheetOpen}
    lines={view.lines}
    {audience}
    durationMs={attrs.durationMs}
    currentMs={playback.currentMs}
    onseek={seek}
    onclose={() => (sheetOpen = false)}
  />
{/if}

<style>
  .voice-memo-pending::after {
    animation-iteration-count: infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    .voice-memo-pending::after {
      animation: none;
    }
  }
</style>
