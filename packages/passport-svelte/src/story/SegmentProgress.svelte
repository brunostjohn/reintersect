<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { Array } from "effect";

  interface Props {
    count: number;
    index: number;
    progress: number;
    class?: string;
  }

  const { count, index, progress, class: className }: Props = $props();

  const parts = $derived(
    Array.makeBy(count, (part) => {
      if (part < index) return { part, fill: 1 };
      if (part > index) return { part, fill: 0 };

      return { part, fill: progress };
    }),
  );
</script>

<div
  class={cn("flex gap-1", className)}
  role="img"
  aria-label={m.passport_story_part({ current: index + 1, total: count })}
>
  {#each parts as { part, fill } (part)}
    <span
      class="h-[3px] flex-1 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--passport-fg)_16%,transparent)]"
    >
      <span
        class="block h-full origin-left bg-[color:var(--passport-fg)]"
        style:transform="scaleX({fill})"
      ></span>
    </span>
  {/each}
</div>
