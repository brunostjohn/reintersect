<script lang="ts">
  import type { SVGAttributes } from "svelte/elements";

  interface Props extends SVGAttributes<SVGSVGElement> {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
  class={className}
  {...props}
>
  <rect width="18" height="18" x="3" y="3" rx="2" />
  <path d="M10 8H8a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h2v-4h-1" />
  <path d="M13 8v8" />
  <path d="M16 16V8h2" />
  <path d="M16 12h1.5" />
</svg>
