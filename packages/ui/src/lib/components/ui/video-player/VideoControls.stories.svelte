<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { loadMediaElements } from "./loadMediaElements.ts";
  import VideoControls, {
    VIDEO_CHROME_HEIGHT_CLASS,
    VIDEO_CONTROLLER_BREAKPOINTS,
  } from "./VideoControls.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const CAPTIONS_VTT = `data:text/vtt;charset=utf-8,${encodeURIComponent(
    "WEBVTT\n\n00:00.000 --> 00:06.000\nThis line comes from the attached captions track.\n\n00:06.000 --> 00:12.000\nOpen the captions menu to turn it off.\n",
  )}`;

  const { Story } = defineMeta({
    title: "Video/VideoControls",
    component: VideoControls,
    tags: ["autodocs"],
  });

  interface StageOptions {
    phone: boolean;
    captions: boolean;
    captionsShowing?: boolean;
    withOverlay?: boolean;
    frameClass?: string;
  }

  const openMenu =
    (name: string, item: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const trigger = await canvas.findByRole("button", { name }, { timeout: 10_000 });

      await waitFor(() => expect(trigger).toBeEnabled(), { timeout: 10_000 });
      await userEvent.click(trigger);

      const page = within(canvasElement.ownerDocument.body);

      await expect(await page.findByRole("menuitemradio", { name: item })).toBeInTheDocument();
    };

  const LANDSCAPE_FRAME_CLASS = "aspect-video w-full max-w-[720px]";
  const PORTRAIT_FRAME_CLASS = "aspect-[9/16] w-[304px]";
</script>

{#snippet overlayDots()}
  <span class="absolute bottom-1/2 left-1/4 mb-px text-[14px] leading-none">❤️</span>
  <span class="absolute bottom-1/2 left-2/3 mb-px text-[14px] leading-none">👀</span>
{/snippet}

{#snippet stage({
  phone,
  captions,
  captionsShowing = false,
  withOverlay = false,
  frameClass = LANDSCAPE_FRAME_CLASS,
}: StageOptions)}
  {#await loadMediaElements()}
    <div class={`rounded-xl border border-border/70 bg-muted ${frameClass}`}></div>
  {:then}
    <Tooltip.Provider>
      <div
        class={`relative overflow-hidden rounded-xl border border-border/70 bg-muted ${frameClass}`}
      >
        <media-controller
          breakpoints={VIDEO_CONTROLLER_BREAKPOINTS}
          autohide="2"
          class={`absolute inset-0 size-full ${VIDEO_CHROME_HEIGHT_CLASS}`}
        >
          <mux-video
            slot="media"
            class="size-full"
            playback-id={MUX_DEMO_PLAYBACK_ID}
            stream-type="on-demand"
            playsinline
            crossorigin="anonymous"
          >
            {#if captions}
              <track
                kind="captions"
                srclang="en"
                label="English"
                src={CAPTIONS_VTT}
                default={captionsShowing}
              >
            {/if}
          </mux-video>
          <VideoControls {phone} timeRangeOverlay={withOverlay ? overlayDots : undefined} />
        </media-controller>
      </div>
    </Tooltip.Provider>
  {/await}
{/snippet}

<Story name="Desktop without captions (public Mux demo playback id)" asChild>
  {@render stage({ phone: false, captions: false })}
</Story>

<Story name="Desktop with a captions track (public Mux demo playback id)" asChild>
  {@render stage({ phone: false, captions: true })}
</Story>

<Story name="Desktop with captions showing (public Mux demo playback id)" asChild>
  {@render stage({ phone: false, captions: true, captionsShowing: true })}
</Story>

<Story name="Desktop with a time range overlay (public Mux demo playback id)" asChild>
  {@render stage({ phone: false, captions: false, withOverlay: true })}
</Story>

<Story name="Desktop narrow portrait stacks the islands (public Mux demo playback id)" asChild>
  {@render stage({
    phone: false,
    captions: true,
    withOverlay: true,
    frameClass: PORTRAIT_FRAME_CLASS,
  })}
</Story>

<Story name="Phone without captions (public Mux demo playback id)" globals={PHONE_VIEWPORT} asChild>
  {@render stage({ phone: true, captions: false })}
</Story>

<Story
  name="Phone with a captions track (public Mux demo playback id)"
  globals={PHONE_VIEWPORT}
  asChild
>
  {@render stage({ phone: true, captions: true, withOverlay: true })}
</Story>

<Story
  name="Desktop speed menu open (public Mux demo playback id)"
  play={openMenu("Speed", "1.5×")}
  asChild
>
  {@render stage({ phone: false, captions: true })}
</Story>

<Story
  name="Desktop captions menu open (public Mux demo playback id)"
  play={openMenu("Captions", "Off")}
  asChild
>
  {@render stage({ phone: false, captions: true })}
</Story>

<Story
  name="Phone more menu open (public Mux demo playback id)"
  globals={PHONE_VIEWPORT}
  play={openMenu("More", "2×")}
  asChild
>
  {@render stage({ phone: true, captions: true })}
</Story>
