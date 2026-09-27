<script lang="ts">
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import VideoControls from "./VideoControls.svelte";

  interface Props {
    phone: boolean;
    playbackRate?: string;
    subtitlesList?: string;
    subtitlesShowing?: string;
    controls?: boolean;
  }

  const { phone, playbackRate, subtitlesList, subtitlesShowing, controls = true }: Props = $props();
</script>

<Tooltip.Provider>
  <media-controller
    autohide="2"
    {...{
      mediaplaybackrate: playbackRate,
      mediasubtitleslist: subtitlesList,
      mediasubtitlesshowing: subtitlesShowing,
    }}
  >
    {#if controls}
      <VideoControls {phone} />
    {/if}
  </media-controller>
</Tooltip.Provider>
