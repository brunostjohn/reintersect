<script lang="ts">
  import type { ChartSeriesIdentity } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { LegendMark } from "./types.ts";
  import ChartMarkerShape from "./ChartMarkerShape.svelte";
  import ChartPattern from "./ChartPattern.svelte";

  interface Props {
    mark: LegendMark;
    color: string;
    identity: ChartSeriesIdentity | undefined;
  }

  const { mark, color, identity }: Props = $props();

  const uid = $props.id();
</script>

{#if mark === "line" && identity !== undefined}
  <svg width="22" height="10" viewBox="0 0 22 10" class="shrink-0" aria-hidden="true">
    <line
      x1="1"
      x2="21"
      y1="5"
      y2="5"
      style:stroke={color}
      stroke-width="2"
      stroke-dasharray={identity.dashArray}
      stroke-linecap={identity.dash === "dotted" ? "round" : "butt"}
    />
    <ChartMarkerShape marker={identity.marker} x={11} y={5} size={6} {color} />
  </svg>
{:else if mark === "bar" && identity !== undefined && identity.pattern !== "solid"}
  <svg width="12" height="12" viewBox="0 0 12 12" class="shrink-0" aria-hidden="true">
    <defs>
      <ChartPattern id="{uid}-pattern" pattern={identity.pattern} {color} />
    </defs>
    <rect
      x="0.5"
      y="0.5"
      width="11"
      height="11"
      rx="2"
      style:fill="url(#{uid}-pattern)"
      style:stroke={color}
    />
  </svg>
{:else}
  <span
    class="size-2.5 shrink-0 rounded-[3px]"
    style:background-color={color}
    aria-hidden="true"
  ></span>
{/if}
