<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import { getCarouselContext } from "#lib/components/ai-elements/inline-citation/carousel-context.svelte.js";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Props = HTMLButtonAttributes & {
    class?: string;
  };

  let { class: className, ...restProps }: Props = $props();

  const carouselContext = getCarouselContext();

  function handleClick() {
    const api = carouselContext?.getApi();
    if (api) {
      api.scrollNext();
    }
  }
</script>

<button
  aria-label={m.common_actions_next()}
  class={cn("shrink-0", className)}
  onclick={handleClick}
  type="button"
  {...restProps}
>
  <ArrowRight class="text-muted-foreground size-4" />
</button>
