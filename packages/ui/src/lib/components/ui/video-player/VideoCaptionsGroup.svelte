<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { formatTextTrackObj } from "media-chrome/dist/utils/captions.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { CAPTIONS_OFF_VALUE, type MediaState } from "./mediaState.svelte.ts";

  interface Props {
    media: MediaState;
  }

  const { media }: Props = $props();

  const tracks = $derived(
    media.subtitlesList.map((track) => ({
      value: formatTextTrackObj(track),
      label: track.label ?? track.language ?? "",
    })),
  );
</script>

<Dropdown.RadioGroup value={media.captionsValue} onValueChange={media.setCaptions}>
  <Dropdown.GroupHeading>{m.video_controls_captions()}</Dropdown.GroupHeading>
  <Dropdown.RadioItem value={CAPTIONS_OFF_VALUE} class="gap-4">
    {m.video_controls_captions_off()}
  </Dropdown.RadioItem>
  {#each tracks as track (track.value)}
    <Dropdown.RadioItem value={track.value} class="gap-4">{track.label}</Dropdown.RadioItem>
  {/each}
</Dropdown.RadioGroup>
