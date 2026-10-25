<script module lang="ts">
  import type { PeerLogoId } from "$lib/story/types";

  const PEER_FILLS: Record<PeerLogoId, string> = {
    kestrel: "linear-gradient(160deg, #ff7a45, #e8431c)",
    orbit: "linear-gradient(160deg, #4f7dff, #2546d8)",
    northwind: "linear-gradient(160deg, #14a38b, #0b6b5f)",
  };
</script>

<script lang="ts">
  interface Props {
    logo: PeerLogoId;
    class?: string;
  }

  const { logo, class: className = "size-4" }: Props = $props();
</script>

<span
  class={[
    "flex shrink-0 select-none items-center justify-center overflow-hidden rounded-[20%] text-white ring-1 ring-white/15",
    className,
  ]}
  style:background-image={PEER_FILLS[logo]}
  aria-hidden="true"
  data-peer-logo={logo}
>
  <svg viewBox="0 0 24 24" aria-hidden="true" class="size-[72%] shrink-0 fill-current">
    {#if logo === "kestrel"}
      <path d="M3 17.5C6.2 10.4 11.9 5.6 21 4c-2.3 6.7-7.6 11.6-18 13.5Z" />
      <path d="M8.2 20.5c4.6-.4 8.3-2.4 10.6-6.2-3 1.9-6.6 3.2-10.6 3.7Z" opacity="0.75" />
    {:else if logo === "orbit"}
      <circle cx="12" cy="12" r="3.4" />
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-dasharray="0 4.3 41.67 4.3"
        transform="rotate(-45 12 12)"
      />
      <circle cx="17.66" cy="6.34" r="2.4" />
    {:else}
      <path d="M12 3 19.6 20.4 12 16.4 4.4 20.4Z" />
    {/if}
  </svg>
</span>
