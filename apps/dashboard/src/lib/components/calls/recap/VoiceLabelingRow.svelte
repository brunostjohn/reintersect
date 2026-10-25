<script lang="ts">
  import type { RecapVoice, RecapVoiceQuote, VoiceClipLoader, VoiceClipResult } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import UserPen from "@lucide/svelte/icons/user-pen";
  import UserX from "@lucide/svelte/icons/user-x";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { isVoiceAlreadyNamed } from "$lib/components/persons/voiceLabelErrors";
  import { useZeroMutation } from "$lib/components/zero";
  import VoiceClipButton from "./VoiceClipButton.svelte";

  const ACTION_CLASS = "group h-7 gap-1.5 pr-2.5 pl-2 text-xs";
  const GLYPH_CLASS = "text-muted-foreground transition-colors group-hover:text-foreground";

  interface Props {
    voice: RecapVoice;
    quotes: readonly RecapVoiceQuote[] | null;
    clip?: VoiceClipResult | null;
    callId: string;
    loadClip?: VoiceClipLoader;
    onname: (voice: RecapVoice, anchor: HTMLElement) => void;
    onquote: (seq: number) => void;
  }

  const { voice, quotes, clip, callId, loadClip, onname, onquote }: Props = $props();

  let problem = $state<string | null>(null);

  const confirm = useZeroMutation(() => ({
    mutator: mutators.voice.labelSpeaker,
    settlement: "authoritative",
    notifyError: false,
    onError: ({ error }) => {
      problem = isVoiceAlreadyNamed(error)
        ? m.calls_recap_voice_already_named()
        : m.calls_recap_voice_label_failed();
    },
  }));

  const label = $derived(m.calls_recap_voice_label({ number: voice.number }));

  const accept = () => {
    if (voice.personId === null || confirm.isPending) return;

    problem = null;
    void confirm.mutate({
      target: { kind: "callParticipant", callId, participantId: voice.participantId },
      person: { personId: voice.personId },
    });
  };
</script>

<li class="flex gap-2.5" data-recap-voice={voice.participantId}>
  <span class="flex h-7 shrink-0 items-center" aria-hidden="true">
    <span
      class="grid size-6 place-items-center rounded-full bg-muted text-[11px] leading-none font-semibold text-muted-foreground tabular-nums"
    >
      {voice.number}
    </span>
  </span>

  <div class="flex min-w-0 flex-1 flex-col gap-1.5">
    <div class="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
      <p class="text-[13px] font-medium leading-5">{label}</p>
      {#if voice.state === "probable" && voice.name !== null}
        <p
          class="min-w-0 text-[13px] leading-5 text-pretty text-muted-foreground [overflow-wrap:anywhere]"
        >
          {m.calls_recap_voice_probably({ name: voice.name })}
        </p>
      {:else if voice.state === "named" && voice.name !== null}
        <p class="flex min-w-0 items-center gap-1 text-[13px] leading-5 text-foreground/80">
          <Check class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="min-w-0 [overflow-wrap:anywhere]">{voice.name}</span>
          <span class="sr-only">{m.calls_recap_voice_named({ name: voice.name })}</span>
        </p>
      {/if}

      <div class="ml-auto flex shrink-0 items-center gap-1.5">
        {#if loadClip && voice.clipKey !== null && clip?.kind !== "none"}
          <VoiceClipButton
            clipKey={voice.clipKey}
            number={voice.number}
            load={loadClip}
            preloaded={clip ?? undefined}
          />
        {/if}
        {#if voice.state === "probable"}
          <Button
            variant="outline"
            size="sm"
            class={ACTION_CLASS}
            disabled={confirm.isPending}
            aria-busy={confirm.isPending}
            onclick={accept}
          >
            <Check class={GLYPH_CLASS} aria-hidden="true" />
            {m.calls_recap_voice_confirm()}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class={[ACTION_CLASS, "text-muted-foreground hover:text-foreground"]}
            disabled={confirm.isPending}
            onclick={(event) => onname(voice, event.currentTarget)}
          >
            <UserX class={GLYPH_CLASS} aria-hidden="true" />
            {m.calls_recap_voice_not_them()}
          </Button>
        {:else if voice.state !== "named"}
          <Button
            variant="outline"
            size="sm"
            class={ACTION_CLASS}
            onclick={(event) => onname(voice, event.currentTarget)}
          >
            <UserPen class={GLYPH_CLASS} aria-hidden="true" />
            {m.calls_recap_voice_whos_this()}
          </Button>
        {/if}
      </div>
    </div>

    {#if problem}
      <p class="text-xs text-muted-foreground" role="alert">{problem}</p>
    {/if}

    {#if quotes === null}
      <p class="text-xs text-muted-foreground">{m.calls_recap_voice_quotes_failed()}</p>
    {:else if quotes.length === 0}
      <p class="text-xs text-muted-foreground">{m.calls_recap_voice_no_quotes()}</p>
    {:else}
      <ul
        class="-mx-2 flex flex-col"
        aria-label={m.calls_recap_voice_quotes_label({ number: voice.number })}
      >
        {#each quotes as quote (quote.seq)}
          <li>
            <button
              type="button"
              class="flex w-full gap-2.5 rounded-md px-2 py-1 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onclick={() => onquote(quote.seq)}
            >
              <span
                class="w-10 shrink-0 text-[11px] leading-5 tabular-nums text-muted-foreground"
                aria-hidden="true"
              >
                {formatCallTimestamp(quote.startMs)}
              </span>
              <span class="sr-only">
                {m.calls_recap_voice_quote_open({ time: formatCallTimestamp(quote.startMs) })}
              </span>
              <span class="min-w-0 text-[13px] leading-5 text-pretty">{quote.text}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</li>
