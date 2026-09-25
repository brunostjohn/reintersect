<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import { getCarouselContext } from "#lib/components/ai-elements/inline-citation/carousel-context.svelte.js";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Props = HTMLButtonAttributes & {
    class?: string;
  };

  let { class: className, ...restProps }: Props = $props();

  const carouselContext = getCarouselContext();

  function handleClick() {
    const api = carouselContext?.getApi();
    if (api) {
      api.scrollPrev();
    }
  }
</script>

<button
  aria-label={m.common_actions_previous()}
  class={cn("shrink-0", className)}
  onclick={handleClick}
  type="button"
  {...restProps}
>
  <ArrowLeft class="text-muted-foreground size-4" />
</button>
