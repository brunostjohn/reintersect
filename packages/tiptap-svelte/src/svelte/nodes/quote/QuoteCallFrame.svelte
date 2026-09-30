<script lang="ts">
  import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSource;
    href?: string;
  }

  const { source, href, ...chrome }: Props = $props();

  const time = $derived(formatVideoTimestamp(source.startMs));
</script>

{#snippet glyph()}
  <Phone class="m-auto size-2.5 text-muted-foreground" aria-hidden="true" />
{/snippet}

<QuoteFrame
  author={m.editor_quote_call_source({ time })}
  avatar={glyph}
  {href}
  sourceLabel={m.editor_quote_call_link_label({ time })}
  {...chrome}
/>
