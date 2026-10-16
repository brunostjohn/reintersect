<script lang="ts">
  import { cn } from "@reintersect/ui";

  interface Props {
    text: string;
    class?: string;
  }

  const { text, class: className }: Props = $props();
</script>

<span
  class={cn(
    "relative inline-block max-w-full overflow-hidden align-top text-muted-foreground",
    className,
  )}
  data-app-thinking=""
>
  <span class="block truncate">{text}</span>
  <span aria-hidden="true" class="thinking-band pointer-events-none absolute inset-0">
    <span class="thinking-glint absolute inset-0 truncate text-foreground/85">{text}</span>
  </span>
</span>

<style>
  .thinking-band {
    mask-image: linear-gradient(90deg, transparent 38%, #000 50%, transparent 62%);
    animation: thinking-band 2.4s linear infinite;
  }

  .thinking-glint {
    animation: thinking-glint 2.4s linear infinite;
  }

  @keyframes thinking-band {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(100%);
    }
  }

  @keyframes thinking-glint {
    from {
      transform: translateX(100%);
    }
    to {
      transform: translateX(-100%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .thinking-band {
      display: none;
    }
  }
</style>
