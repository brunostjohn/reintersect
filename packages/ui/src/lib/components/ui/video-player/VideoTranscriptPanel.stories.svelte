<script lang="ts" module>
  import type { ComponentProps } from "svelte";
  import type { VideoCue } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import VideoTranscriptPanel from "./VideoTranscriptPanel.svelte";

  const { Story } = defineMeta({
    title: "VideoPlayer/VideoTranscriptPanel",
    component: VideoTranscriptPanel,
    tags: ["autodocs"],
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const LONG_CUE_COUNT = 1500;

  const LINES = [
    "Okay, so this is the new onboarding flow we talked about on Monday.",
    "The first thing you'll notice is the workspace name moved up.",
    "We dropped the second step entirely, it was mostly asking for things we already had.",
    "Invites now happen inline, right here, without a modal.",
    "If you skip this, it comes back as a gentle nudge in the sidebar.",
    "The empty state on the home page is where I'd love your thoughts.",
    "Let me know if the copy on this button reads right to you.",
    "That's everything, reply at the moment you want to talk about.",
  ];

  const cue = (seq: number): VideoCue => ({
    seq,
    startMs: 1000 + seq * 4200,
    endMs: 1000 + seq * 4200 + 3900,
    text: LINES[seq % LINES.length] ?? "",
  });

  const shortCues = Array.from({ length: LINES.length }, (_, seq) => cue(seq));
  const longCues = Array.from({ length: LONG_CUE_COUNT }, (_, seq) => cue(seq));

  type PanelProps = ComponentProps<typeof VideoTranscriptPanel>;
</script>

{#snippet panel(props: Omit<PanelProps, "onSeek">)}
  <div class="w-[540px] max-w-full rounded-xl border border-border/70 bg-background p-1">
    <VideoTranscriptPanel {...props} onSeek={fn()} />
  </div>
{/snippet}

<Story name="Loading" asChild>
  {@render panel({ state: "loading", cues: [], activeSeq: null })}
</Story>

<Story name="Error" asChild>
  {@render panel({ state: "error", cues: [], activeSeq: null, onRetry: fn() })}
</Story>

<Story name="Empty cues" asChild>
  {@render panel({ state: "ready", cues: [], activeSeq: null })}
</Story>

<Story
  name="Populated with active cue"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const active = await canvas.findByRole("button", { current: true });
    await expect(active).toHaveTextContent(LINES[3] ?? "");
    await expect(active.parentElement).toHaveClass("bg-muted/50");
  }}
>
  {@render panel({
    state: "ready",
    cues: shortCues,
    activeSeq: 3,
    onQuote: fn(),
    onReplyHere: fn(),
  })}
</Story>

<Story name="Long list" asChild>
  {@render panel({
    state: "ready",
    cues: longCues,
    activeSeq: LONG_CUE_COUNT - 12,
    onQuote: fn(),
    onReplyHere: fn(),
  })}
</Story>

<Story
  name="Phone with actions"
  globals={PHONE_VIEWPORT}
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Show actions for 0:05" }));
    await expect(canvas.getByRole("button", { name: "Quote this line" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Reply at 0:05" })).toBeInTheDocument();
  }}
>
  {@render panel({
    state: "ready",
    cues: shortCues,
    activeSeq: 1,
    phone: true,
    onQuote: fn(),
    onReplyHere: fn(),
  })}
</Story>
