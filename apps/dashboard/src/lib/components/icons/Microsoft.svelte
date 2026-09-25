<script lang="ts">
  import type { SVGAttributes } from "svelte/elements";

  interface Props extends SVGAttributes<SVGSVGElement> {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();
</script>

<svg {...props} class={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 23 23">
  <!-- i18n-ignore: provider brand name -->
  <title>Microsoft</title>
  <!-- <path fill="currentColor" d="M0 0h23v23H0z" /> -->
  <path fill="currentColor" d="M1 1h10v10H1z" />
  <path fill="currentColor" d="M12 1h10v10H12z" />
  <path fill="currentColor" d="M1 12h10v10H1z" />
  <path fill="currentColor" d="M12 12h10v10H12z" />
</svg>
