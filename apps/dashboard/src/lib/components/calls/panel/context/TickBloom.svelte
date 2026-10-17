<script lang="ts">
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    blooming?: boolean;
    class?: string;
  }

  const { blooming = false, class: className }: Props = $props();
</script>

<span
  class={cn(
    "relative inline-flex size-3.5 shrink-0 items-center justify-center",
    blooming && "tick-colour",
    className,
  )}
  data-blooming={blooming || undefined}
  aria-hidden="true"
>
  {#if blooming}
    <span class="tick-ring absolute inset-0 rounded-full border border-current"></span>
  {/if}
  <span class={cn("inline-flex", blooming && "tick-check")}>
    <CircleCheck class="size-3.5" />
  </span>
</span>

<style>
  .tick-colour {
    animation: tick-colour 1200ms cubic-bezier(0.2, 0, 0, 1) both;
  }

  .tick-check {
    animation: tick-check 1200ms cubic-bezier(0.2, 0, 0, 1) both;
  }

  .tick-ring {
    animation: tick-ring 1200ms cubic-bezier(0.2, 0, 0, 1) both;
  }

  @keyframes tick-colour {
    from,
    70% {
      color: hsl(var(--foreground));
    }
  }

  @keyframes tick-check {
    from {
      transform: scale(0.6);
      opacity: 0;
    }

    25% {
      opacity: 1;
    }

    to {
      transform: scale(1);
      opacity: 1;
    }
  }

  @keyframes tick-ring {
    from {
      transform: scale(0.6);
      opacity: 0.6;
    }

    to {
      transform: scale(2.2);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tick-colour,
    .tick-check,
    .tick-ring {
      animation: none;
    }

    .tick-ring {
      display: none;
    }
  }
</style>
