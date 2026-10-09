<script module lang="ts">
  import { PUBLIC_LINK_EMBED_HEIGHT } from "@reintersect/effect/schema/permalinkUrls";

  export const EMBED_CARD_FRAME =
    "@container flex w-full flex-col overflow-hidden rounded-xl border bg-card p-4 text-card-foreground";

  export const EMBED_CARD_HEIGHT = `${PUBLIC_LINK_EMBED_HEIGHT}px`;

  export const EMBED_CARD_MARK = "ml-auto h-3.5 w-auto shrink-0 text-foreground";
</script>

<script lang="ts">
  import type { PublicLinkStateMetaOptions } from "$lib/publicLinks/meta";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { publicLinkStateCopy } from "$lib/publicLinks/meta";

  interface Props {
    state: PublicLinkStateMetaOptions["state"];
  }

  const { state }: Props = $props();

  const copy = $derived(publicLinkStateCopy(state));
</script>

<div class={EMBED_CARD_FRAME} style:height={EMBED_CARD_HEIGHT} data-embed-card="">
  <div class="flex h-4 items-center"><ReintersectMark class={EMBED_CARD_MARK} /></div>
  <p class="mt-2.5 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-foreground">
    {copy.title}
  </p>
  <p class="mt-1 line-clamp-3 text-[13px] leading-5 text-muted-foreground">{copy.hint}</p>
</div>
