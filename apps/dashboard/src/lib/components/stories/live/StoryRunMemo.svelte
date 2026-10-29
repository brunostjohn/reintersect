<script module lang="ts">
  const MEMO_CHIP_CLASS =
    "inline-flex items-center rounded-md border border-border/70 bg-muted px-2 py-1 text-sm leading-none text-muted-foreground tabular-nums";
</script>

<script lang="ts">
  import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
  import type { VoiceMemoSource } from "$lib/components/circleChat/tray/types";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { speakerLabel } from "$lib/components/circleChat/tray/voiceMemoLabels";
  import { voiceMemoView } from "$lib/components/circleChat/tray/voiceMemoView";
  import { PersonCardTrigger } from "$lib/components/persons";
  import { storyMemoOutsideSpeaker, storyMemoTurns } from "./storyRunMemos";

  interface Props {
    attrs: VoiceMemoAttrs;
    memo?: VoiceMemoSource | null;
    class?: string;
  }

  const { attrs, memo, class: className }: Props = $props();

  const view = $derived(voiceMemoView({ memo: memo ?? undefined, filedPostId: null }));
  const turns = $derived(view.phase === "ready" ? storyMemoTurns(view.lines) : []);
  const chipLabel = $derived(
    m.editor_voice_memo_duration({ duration: formatVideoTimestamp(attrs.durationMs) }),
  );
</script>

<div
  class={cn("flex min-w-0 flex-col items-start gap-1.5", className)}
  data-story-run-memo={attrs.id}
  data-story-run-memo-transcript={turns.length > 0 ? "" : undefined}
>
  <span class={MEMO_CHIP_CLASS}>{chipLabel}</span>
  {#if turns.length > 0}
    <ol
      class="m-0 flex w-full min-w-0 list-none flex-col gap-1 p-0 text-sm leading-[1.5]"
      aria-label={m.voice_memos_transcript()}
    >
      {#each turns as turn (turn.key)}
        {@const outsideId = Option.getOrUndefined(storyMemoOutsideSpeaker(turn.speaker))}
        {@const name = turn.speaker === undefined ? null : speakerLabel(turn.speaker)}
        <li
          class="min-w-0 [overflow-wrap:anywhere] [text-wrap:pretty]"
          data-story-run-memo-turn={turn.key}
        >
          {#if name !== null && outsideId !== undefined}
            <PersonCardTrigger
              personId={outsideId}
              name={turn.speaker?.name ?? name}
              class="mr-1.5 font-medium"
            >
              {name}
            </PersonCardTrigger>
            <span class="mr-1.5 text-muted-foreground">{m.voice_memos_external()}</span>
          {:else if name !== null}
            <span class="mr-1.5 font-medium">{name}</span>
          {/if}
          <span>{turn.text}</span>
        </li>
      {/each}
    </ol>
  {/if}
</div>
