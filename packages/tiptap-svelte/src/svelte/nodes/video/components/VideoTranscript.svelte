<script lang="ts">
  import type { VideoCue } from "@reintersect/ui/video-player";
  import type { Attachment } from "svelte/attachments";
  import type { ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
  import type { VideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
  import type { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
  import type { VideoSurfaceKind } from "#svelte/nodes/video/types.ts";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { videoMomentLabel } from "@reintersect/tiptap/isomorphic";
  import * as Collapsible from "@reintersect/ui/components/Collapsible";
  import { cn } from "@reintersect/ui/utils";
  import { findActiveCue, VideoTranscriptPanel } from "@reintersect/ui/video-player";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { NO_VIDEO_DATA, useVideoAdapter } from "#svelte/nodes/video/adapter.ts";

  interface Props {
    fileUploadId: string;
    title: string;
    surface: VideoSurfaceKind;
    durationMs: number | null;
    controller: VideoPlayerController;
    actions?: VideoMomentActions;
    phone: boolean;
  }

  const { fileUploadId, title, surface, durationMs, controller, actions, phone }: Props = $props();

  const PANEL_STATES = {
    loading: "loading",
    incomplete: "ready",
    complete: "ready",
    notFound: "error",
    error: "error",
  } as const satisfies Record<ReactiveQueryStatus, "loading" | "ready" | "error">;

  const adapter = useVideoAdapter();

  let open = $state(false);
  let opened = $state(false);
  let reported = $state(false);

  const transcript =
    adapter?.useTranscript?.(() => ({ fileUploadId, enabled: opened })) ?? NO_VIDEO_DATA;

  const cues = $derived(transcript.current?.cues ?? []);
  const panelState = $derived(PANEL_STATES[transcript.status]);
  const activeSeq = $derived(
    Option.match(findActiveCue(cues, controller.currentTimeMs), {
      onNone: () => null,
      onSome: (cue) => cue.seq,
    }),
  );
  const label = $derived(
    durationMs === null
      ? m.video_transcript_label()
      : m.video_transcript_label_with_duration({ time: formatVideoTimestamp(durationMs) }),
  );

  $effect(() => {
    const data = transcript.current;
    if (!opened || data === undefined || untrack(() => reported)) return;

    reported = true;
    adapter?.onOutcome({
      event: "video_transcript_opened",
      fileUploadId,
      surface,
      cueCount: data.cues.length,
    });
  });

  const momentLabel = $derived(videoMomentLabel(title));

  const onOpenChange = (next: boolean) => {
    if (next) opened = true;
  };

  const revealWhenOpen: Attachment<HTMLElement> = (panel) => {
    if (!open) return;

    const frame = requestAnimationFrame(() => {
      const allowance = Number.parseFloat(getComputedStyle(panel).scrollMarginBottom) || 0;
      if (panel.getBoundingClientRect().bottom <= window.innerHeight - allowance) return;

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView({ block: "end", behavior: reducedMotion ? "auto" : "smooth" });
    });

    return () => cancelAnimationFrame(frame);
  };

  const seek = (ms: number) => {
    controller.seekFrom("transcript", ms, { play: true });
  };

  const quote = (cue: VideoCue) => {
    actions?.quoteAt({
      assetId: fileUploadId,
      timeMs: cue.startMs,
      label: momentLabel,
      text: cue.text,
    });
  };

  const replyHere = (cue: VideoCue) => {
    actions?.replyAt(
      { assetId: fileUploadId, timeMs: cue.startMs, label: momentLabel },
      "transcript_reply",
    );
  };
</script>

<Collapsible.Root bind:open {onOpenChange} class="w-full">
  <Collapsible.Trigger
    class={cn(
      "group -ml-2 flex items-center gap-1 rounded-md px-2 text-[13px] tabular-nums text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      phone ? "h-11" : "h-7",
    )}
  >
    <ChevronRight
      class="size-3.5 motion-safe:transition-transform group-data-[state=open]:rotate-90"
      aria-hidden="true"
    />
    {label}
  </Collapsible.Trigger>
  <Collapsible.Content class="pt-1">
    <div class="scroll-mb-[var(--video-transcript-scroll-margin,10rem)]" {@attach revealWhenOpen}>
      <VideoTranscriptPanel
        state={panelState}
        {cues}
        {activeSeq}
        {phone}
        onSeek={seek}
        onQuote={actions ? quote : undefined}
        onReplyHere={actions ? replyHere : undefined}
        onRetry={transcript.refresh}
      />
    </div>
  </Collapsible.Content>
</Collapsible.Root>
