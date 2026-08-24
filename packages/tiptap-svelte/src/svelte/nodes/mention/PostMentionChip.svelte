<script lang="ts">
  interface Props {
    emoji: string;
    title: string;
    accessibleLabel: string;
  }

  const { emoji, title, accessibleLabel }: Props = $props();
</script>

<span
  class="inline-flex min-w-0 max-w-full items-center gap-1"
  role="img"
  aria-label={accessibleLabel}
>
  <span
    class="flex size-3.5 shrink-0 select-none items-center justify-center bg-transparent text-[0.9em] leading-none"
    >{emoji}</span
  >
  <span class="min-w-0 max-w-[60ch] shrink truncate no-underline decoration-transparent"
    >{title}</span
  >
</span>
