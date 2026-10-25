<script lang="ts">
  import type { WhosThisScope } from "$lib/components/persons/types";
  import type { VoiceLineView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { formatClock } from "@reintersect/voice";
  import { PersonCardTrigger } from "$lib/components/persons";
  import { countsAsPerson } from "$lib/components/persons/voiceDisplay";
  import { speakerLabel } from "./voiceMemoLabels";

  interface Props {
    line: VoiceLineView;
    active?: boolean;
    audience?: WhosThisScope | null;
    onseek: (ms: number) => void;
    class?: string;
  }

  const { line, active = false, audience = null, onseek, class: className }: Props = $props();

  const clock = $derived(formatClock(line.startMs));
  const name = $derived(line.speaker === undefined ? null : speakerLabel(line.speaker));
  const externalId = $derived(
    line.speaker?.external === true && countsAsPerson(line.speaker.state)
      ? line.speaker.personId
      : null,
  );
  const context = $derived({ audience });
</script>

<div
  class={cn(
    "relative flex w-full min-w-0 gap-2 rounded-md px-1.5 py-1 text-left text-[13px] leading-5 transition-colors has-[>button:hover]:bg-muted/50",
    active && "bg-muted/40",
    className,
  )}
  data-voice-memo-line={line.seq}
>
  <button
    type="button"
    class="absolute inset-0 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    aria-label={m.voice_memos_play_from({ time: clock })}
    aria-current={active ? "true" : undefined}
    onclick={() => onseek(line.startMs)}
  ></button>
  <span
    class="pointer-events-none w-9 shrink-0 text-[11px] leading-5 text-muted-foreground tabular-nums"
    aria-hidden="true"
  >
    {clock}
  </span>
  <span class="pointer-events-none min-w-0 flex-1 [overflow-wrap:anywhere] [text-wrap:pretty]">
    {#if name !== null && externalId !== null}
      <PersonCardTrigger
        personId={externalId}
        {name}
        {context}
        class="pointer-events-auto relative mr-1.5 font-medium"
      >
        {name}
      </PersonCardTrigger>
      <span class="mr-1.5 text-muted-foreground">{m.voice_memos_external()}</span>
    {:else if name !== null}
      <span class="mr-1.5 font-medium">{name}</span>
    {/if}
    <span>{line.text}</span>
  </span>
</div>
