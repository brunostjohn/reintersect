<script lang="ts">
  import type { SVGAttributes } from "svelte/elements";

  interface Props extends SVGAttributes<SVGSVGElement> {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();
</script>

<svg {...props} class={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <!-- i18n-ignore: product name -->
  <title>Cursor</title>

  <polygon fill="#BCBCBC" points="23.974,4 6.97,14 6.97,34 23.998,44 40.97,34 40.97,14" />
  <g
    fill="none"
    stroke="#BCBCBC"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    stroke-miterlimit="10"
  >
    <line x1="7.97" y1="33" x2="23.579" y2="24.454" />
    <line x1="23.972" y1="5.903" x2="23.966" y2="15.864" />
    <line x1="39.97" y1="33" x2="32.97" y2="29" />
  </g>
  <polygon fill="#757575" points="23.974,4 6.97,14 6.97,34 23.97,24" />
  <polygon fill="#424242" points="23.981,14 40.97,14 40.97,34 23.971,24" />
  <polygon fill="#616161" points="40.97,14 23.966,17 23.974,4" />
  <polygon fill="#616161" points="6.97,14 23.981,16.881 23.966,24 6.97,34" />
  <polygon fill="#EDEDED" points="6.97,14 23.97,24 23.998,44 40.97,14" />
</svg>
