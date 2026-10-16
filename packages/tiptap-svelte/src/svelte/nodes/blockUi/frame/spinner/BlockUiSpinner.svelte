<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { markOffscreen } from "#svelte/nodes/blockUi/frame/offscreen.ts";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span
  class="block-ui-spinner inline-flex shrink-0 motion-safe:animate-spin"
  aria-hidden="true"
  data-block-ui-spinner
  {@attach markOffscreen}
>
  <LoaderCircle class={className} aria-hidden="true" />
</span>

<style>
  @media (prefers-reduced-motion: reduce) {
    .block-ui-spinner {
      animation: block-ui-busy-pulse 1.6s ease-in-out infinite;
    }
  }

  .block-ui-spinner:global([data-offscreen]) {
    animation: none;
  }

  @keyframes block-ui-busy-pulse {
    0%,
    100% {
      opacity: 1;
    }

    50% {
      opacity: 0.45;
    }
  }
</style>
