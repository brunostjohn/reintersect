<script lang="ts">
  import type { Snippet } from "svelte";
  import { Tooltip } from "@reintersect/ui";

  interface Props {
    phone?: boolean;
    children: Snippet;
  }

  const { phone = false, children }: Props = $props();
</script>

<Tooltip.Provider delayDuration={700}>
  {#if phone}
    <div class="flex min-h-dvh items-center justify-center bg-neutral-950 py-6">
      <div
        class="relative h-[844px] w-[390px] shrink-0 overflow-hidden [transform:translateZ(0)] [&>*]:!h-full"
      >
        {@render children()}
      </div>
    </div>
  {:else}
    {@render children()}
  {/if}
</Tooltip.Provider>
