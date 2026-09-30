<script module lang="ts">
  const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
</script>

<script lang="ts">
  import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import { m } from "@reintersect/copy/messages";
  import { quoteSourceHash } from "@reintersect/tiptap/isomorphic";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallMessageSource;
    linked: boolean;
  }

  const { source, linked, ...chrome }: Props = $props();

  const time = $derived(TIME_FORMAT.format(source.sentAt));
</script>

{#snippet glyph()}
  <MessageSquare class="m-auto size-2.5 text-muted-foreground" aria-hidden="true" />
{/snippet}

<QuoteFrame
  author={m.editor_quote_call_message_source({ name: source.authorName, time })}
  avatar={glyph}
  href={linked ? quoteSourceHash(source) : undefined}
  sourceLabel={m.editor_quote_call_message_link_label({ name: source.authorName, time })}
  {...chrome}
/>
