<script lang="ts">
  interface Props {
    size: number;
  }

  const { size }: Props = $props();
</script>

<svg
  class="compare-slack-default"
  width={size}
  height={size}
  viewBox="0 0 36 36"
  aria-hidden="true"
>
  <rect width="36" height="36" rx="6" fill="#2a9d8f" />
  <circle cx="18" cy="14" r="6.5" fill="#d9f2ee" />
  <path d="M5.5 36c1.2-7.2 6.3-11.5 12.5-11.5S29.3 28.8 30.5 36Z" fill="#d9f2ee" />
</svg>
