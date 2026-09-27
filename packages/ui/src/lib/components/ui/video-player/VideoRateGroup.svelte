<script lang="ts">
  import type { MediaState } from "./mediaState.svelte.ts";
  import { m } from "@reintersect/copy/messages";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";

  interface Props {
    media: MediaState;
  }

  const { media }: Props = $props();

  const PLAYBACK_RATES = [1, 1.25, 1.5, 2];
</script>

<Dropdown.RadioGroup
  value={String(media.playbackRate)}
  onValueChange={(value) => media.setPlaybackRate(Number(value))}
>
  <Dropdown.GroupHeading>{m.video_controls_speed()}</Dropdown.GroupHeading>
  {#each PLAYBACK_RATES as rate (rate)}
    <Dropdown.RadioItem value={String(rate)} class="gap-4 tabular-nums">
      {m.video_controls_speed_rate({ rate: String(rate) })}
    </Dropdown.RadioItem>
  {/each}
</Dropdown.RadioGroup>
