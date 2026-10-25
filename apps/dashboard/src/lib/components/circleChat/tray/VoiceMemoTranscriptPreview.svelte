<script lang="ts">
  import type { WhosThisScope } from "$lib/components/persons/types";
  import type { VoiceLineView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import VoiceMemoLine from "./VoiceMemoLine.svelte";

  interface Props {
    gist: string | null;
    lines: ReadonlyArray<VoiceLineView>;
    more: boolean;
    audience: WhosThisScope;
    onseek: (ms: number) => void;
    onopen: () => void;
  }

  const { gist, lines, more, audience, onseek, onopen }: Props = $props();
</script>

<div class="flex flex-col gap-2 pt-2">
  {#if gist !== null}
    <div class="flex flex-col gap-0.5 @[26rem]/memo:hidden" data-voice-memo-gist="">
      <p class="text-xs font-medium leading-5 text-muted-foreground">
        {m.voice_memos_summary_label()}
      </p>
      <MachineText wrap class="text-[13px] leading-5 [overflow-wrap:anywhere]">{gist}</MachineText>
    </div>
  {/if}

  <ol class="-mx-1.5 flex flex-col" aria-label={m.voice_memos_transcript()}>
    {#each lines as line (line.seq)}
      <li><VoiceMemoLine {line} {audience} {onseek} /></li>
    {/each}
  </ol>

  {#if more}
    <button
      type="button"
      class="-ml-1.5 inline-flex h-7 items-center self-start rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onclick={onopen}
    >
      {m.voice_memos_open_transcript()}
    </button>
  {/if}
</div>
