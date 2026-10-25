<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { WhosThisAction, WhosThisScope } from "$lib/components/persons/types";
  import type { RecapVoice, RecapVoiceQuotes, VoiceClipLoader, VoiceClipResult } from "./types";
  import { m } from "@reintersect/copy/messages";
  import WhosThisPicker from "$lib/components/persons/WhosThisPicker.svelte";
  import { namedMeanwhile, RECAP_VOICES_ANCHOR } from "./recapVoices";
  import VoiceLabelingRow from "./VoiceLabelingRow.svelte";

  interface Naming {
    readonly voice: RecapVoice;
    readonly anchor: HTMLElement;
  }

  interface Props {
    voices: readonly RecapVoice[];
    quotes: RecapVoiceQuotes;
    clips?: ReadonlyMap<string, VoiceClipResult | null>;
    callId: string;
    audience: WhosThisScope;
    loadClip?: VoiceClipLoader;
    picking?: boolean;
    onquote: (seq: number) => void;
  }

  let {
    voices,
    quotes,
    clips,
    callId,
    audience,
    loadClip,
    picking = $bindable(false),
    onquote,
  }: Props = $props();

  const headingId = $props.id();

  let naming = $state.raw<Naming | null>(null);

  const action = $derived<WhosThisAction | null>(
    naming === null
      ? null
      : {
          kind: "label",
          target: { kind: "callParticipant", callId, participantId: naming.voice.participantId },
          number: naming.voice.number,
        },
  );
  const namedAs = $derived(naming === null ? null : namedMeanwhile(voices, naming.voice));

  const quotesFor = (voice: RecapVoice) =>
    quotes.kind === "error" ? null : (quotes.byVoice.get(voice.participantId) ?? []);

  const landOnHash: Attachment<HTMLElement> = (element) => {
    if (location.hash !== `#${RECAP_VOICES_ANCHOR}`) return;

    element.scrollIntoView({ block: "start" });
  };
</script>

<section
  id={RECAP_VOICES_ANCHOR}
  class="flex scroll-mt-6 flex-col gap-4"
  aria-labelledby={headingId}
  {@attach landOnHash}
>
  <div class="flex flex-col gap-1">
    <h2 id={headingId} class="text-sm font-semibold leading-5">{m.calls_recap_voices_title()}</h2>
    <p class="text-[13px] leading-5 text-muted-foreground">{m.calls_recap_voices_hint()}</p>
  </div>

  <ul class="flex flex-col gap-5">
    {#each voices as voice (voice.participantId)}
      <VoiceLabelingRow
        {voice}
        quotes={quotesFor(voice)}
        clip={voice.clipKey === null ? undefined : clips?.get(voice.clipKey)}
        {callId}
        {loadClip}
        onname={(target, anchor) => {
          naming = { voice: target, anchor };
          picking = true;
        }}
        {onquote}
      />
    {/each}
  </ul>
</section>

<WhosThisPicker
  open={picking}
  anchor={naming?.anchor ?? null}
  {audience}
  {action}
  {namedAs}
  onclose={() => (picking = false)}
/>
