<script lang="ts">
  import type { QuoteChromeProps } from "./types";
  import NotebookText from "@lucide/svelte/icons/notebook-text";
  import { m } from "@reintersect/copy/messages";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    title?: string;
    href?: string;
    note?: string | null;
  }

  const { title, href, note, ...chrome }: Props = $props();

  const author = $derived(
    title === undefined
      ? m.editor_quote_call_summary_source_untitled()
      : m.editor_quote_call_summary_source({ title }),
  );
</script>

{#snippet glyph()}
  <NotebookText class="m-auto size-2.5 text-muted-foreground" aria-hidden="true" />
{/snippet}

<QuoteFrame
  {author}
  avatar={glyph}
  {href}
  {note}
  sourceLabel={m.editor_quote_call_summary_link_label()}
  {...chrome}
/>
