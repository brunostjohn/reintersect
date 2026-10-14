<script lang="ts">
  import type { PinnedHeading } from "./pinnedHeading.svelte";
  import FilesHeading from "./FilesHeading.svelte";

  interface Props {
    pinned: PinnedHeading | null;
    now: number;
    height: number;
    hrefFor: (postId: string) => string;
  }

  let { pinned, now, height = $bindable(), hrefFor }: Props = $props();
</script>

{#if pinned !== null}
  <div
    class="pointer-events-none sticky top-0 z-20 h-0"
    aria-hidden="true"
    data-files-pinned-heading=""
  >
    <div
      bind:offsetHeight={height}
      class="pointer-events-auto"
      style:transform="translateY({pinned.push}px)"
    >
      <FilesHeading group={pinned.group} {now} {hrefFor} pinned />
    </div>
  </div>
{/if}
