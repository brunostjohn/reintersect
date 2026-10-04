<script module lang="ts">
  import { hydratedTimeFormat } from "#svelte/nodes/hydratedTime.ts";

  const CLOCK_TIME = { hour: "numeric", minute: "2-digit" } as const;

  const sentAtLabel = hydratedTimeFormat(CLOCK_TIME, CLOCK_TIME);
</script>

<script lang="ts">
  import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import { m } from "@reintersect/copy/messages";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallMessageSource;
    href?: string;
  }

  const { source, href, ...chrome }: Props = $props();

  const hydration = useContentHydration();

  const sentAt = $derived({
    label: sentAtLabel(source.sentAt, hydration.current),
    datetime: new Date(source.sentAt).toISOString(),
  });
</script>

{#snippet glyph()}
  <MessageSquare class="m-auto size-2.5 text-muted-foreground" aria-hidden="true" />
{/snippet}

<QuoteFrame
  author={m.editor_quote_call_message_source({ name: source.authorName })}
  time={sentAt}
  avatar={glyph}
  {href}
  sourceLabel={m.editor_quote_call_message_link_label({
    name: source.authorName,
    time: sentAt.label,
  })}
  {...chrome}
/>
