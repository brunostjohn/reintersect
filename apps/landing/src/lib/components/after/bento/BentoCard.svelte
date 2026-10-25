<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { CtaSurface } from "$lib/analytics/landing-events";
  import type { CopyText } from "$lib/copy/types";
  import CopySegments from "$lib/components/CopySegments.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import { trackGlare } from "./pointer-glare";

  interface Props {
    title: string;
    body: CopyText;
    surface: CtaSurface;
    rewinds?: boolean;
    children: Snippet;
  }

  const { title, body, surface, rewinds = false, children }: Props = $props();

  const PLAY_MS = 1400;

  const HOLD_MS = 3000;

  const REWIND_MS = 600;

  let held = $state<string>();
  let playback = $state<"play" | "rewind">();

  const respond: Attachment<HTMLElement> = (card) => {
    const clock = { timer: 0, frame: 0, played: false, replay: false };

    const after = (ms: number, next: () => void) => {
      clearTimeout(clock.timer);
      clock.timer = window.setTimeout(next, ms);
    };

    const linger = () => {
      if (playback !== "play" || !clock.played || held !== undefined) return;

      after(HOLD_MS, () => {
        playback = "rewind";
        after(REWIND_MS, rest);
      });
    };

    const rest = () => {
      playback = undefined;
      clock.played = false;
      if (!clock.replay) return;

      clock.replay = false;
      play();
    };

    const finish = () => {
      clock.played = true;
      if (rewinds) linger();
      else rest();
    };

    const play = () => {
      if (clock.frame) return;
      if (playback === "rewind") {
        clock.replay = true;
        return;
      }
      if (playback === "play") {
        if (clock.played) clearTimeout(clock.timer);
        linger();
        return;
      }

      clock.frame = requestAnimationFrame(() => {
        clock.frame = requestAnimationFrame(() => {
          clock.frame = 0;
          playback = "play";
          after(PLAY_MS, finish);
        });
      });
    };

    const enter = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      held = event.pointerType;
      play();
    };

    const leave = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      held = undefined;
      clock.replay = false;
      linger();
    };

    const press = (event: PointerEvent) => {
      if (event.pointerType === "touch") held = "touch";
    };

    const release = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;

      held = undefined;
      play();
    };

    const cancel = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;

      held = undefined;
      linger();
    };

    const untrack = trackGlare(card);
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    card.addEventListener("pointerdown", press);
    card.addEventListener("pointerup", release);
    card.addEventListener("pointercancel", cancel);

    return () => {
      clearTimeout(clock.timer);
      cancelAnimationFrame(clock.frame);
      untrack();
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
      card.removeEventListener("pointerdown", press);
      card.removeEventListener("pointerup", release);
      card.removeEventListener("pointercancel", cancel);
    };
  };
</script>

<article
  class="bento-card"
  data-held={held}
  data-play={playback === "play" ? "" : undefined}
  data-rewind={playback === "rewind" ? "" : undefined}
  style:--bento-rewind={rewinds ? `${REWIND_MS}ms` : undefined}
  {@attach respond}
>
  <div class="bento-panel">
    <div class="bento-stage" inert aria-hidden="true">
      <ReplicaRoot compact={false}>
        <div class="bento-fragment">{@render children()}</div>
      </ReplicaRoot>
    </div>
    <div class="bento-copy">
      <h3 class="bento-title">{title}</h3>
      <p class="bento-body"><CopySegments text={body} {surface} /></p>
    </div>
  </div>
</article>
