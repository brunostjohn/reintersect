<script lang="ts">
  import type { WhosThisCandidate } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { getContext, setContext } from "svelte";
  import {
    VOICE_LABEL_REJECTIONS,
    type VoiceLabelRejection,
  } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import WhosThisPicker from "./WhosThisPicker.svelte";

  interface Props {
    rejection?: VoiceLabelRejection;
    namedAs?: WhosThisCandidate | null;
  }

  const { rejection = "none", namedAs = null }: Props = $props();

  const SPEAKER = { id: "speaker-unknown", number: 3 };

  const zero = getContext<Record<string, unknown>>(ZERO_CONTEXT_KEY);
  const success = { type: "success" as const };

  setContext(ZERO_CONTEXT_KEY, {
    ...zero,
    mutateRaw: () => ({
      client: Promise.resolve(success),
      server: Promise.resolve(
        rejection === "none"
          ? success
          : { type: "error" as const, error: VOICE_LABEL_REJECTIONS[rejection] },
      ),
    }),
  });

  let anchor = $state<HTMLElement | null>(null);
  let open = $state(true);
</script>

<div class="flex min-h-[28rem] items-start px-4 py-6">
  <button
    bind:this={anchor}
    type="button"
    class="rounded-sm text-[13px] text-muted-foreground hover:text-foreground"
    onclick={() => (open = true)}
  >
    {m.voice_memos_whos_this()}
  </button>
</div>

{#if anchor !== null && open}
  <WhosThisPicker
    open
    {anchor}
    audience={{ kind: "circle", teamId: "team-launch", teamSlug: "launch" }}
    action={{
      kind: "label",
      target: { kind: "memoSpeaker", memoId: "memo-story", speakerId: SPEAKER.id },
      number: SPEAKER.number,
    }}
    {namedAs}
    onclose={() => (open = false)}
  />
{/if}
