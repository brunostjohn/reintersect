<script lang="ts">
  import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
  import { m } from "@reintersect/copy/messages";
  import { EMBED_PROVIDER_NAMES } from "@reintersect/effect/schema/embeds";
  import EmbedProviderMark from "./EmbedProviderMark.svelte";

  interface Props {
    provider: EmbedProvider;
    href: string;
    title: string | undefined;
  }

  const { provider, href, title }: Props = $props();

  const label = $derived(
    title ?? m.editor_references_embed_view_on({ provider: EMBED_PROVIDER_NAMES[provider] }),
  );
</script>

<a
  {href}
  target="_blank"
  rel="noopener noreferrer"
  class="notiptap inline-flex max-w-full items-center gap-1.5 break-all text-foreground underline underline-offset-2"
  data-reference-block-state="link"
>
  <EmbedProviderMark {provider} tinted class="size-3.5" />
  <span class="min-w-0">{label}</span
  ><span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
</a>
