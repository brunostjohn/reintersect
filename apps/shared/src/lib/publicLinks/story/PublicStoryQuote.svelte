<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PublicStoryQuoteAttrsWire } from "./types";
  import CornerUpRight from "@lucide/svelte/icons/corner-up-right";
  import Phone from "@lucide/svelte/icons/phone";
  import Video from "@lucide/svelte/icons/video";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import { m } from "@reintersect/copy/messages";
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { storyQuoteDate, storyQuoteSource } from "./storyQuote";

  interface Props {
    attrs: PublicStoryQuoteAttrsWire;
    content: JSONContent;
    memoKey: string;
  }

  const { attrs, content, memoKey }: Props = $props();

  const viewer = useViewerContent();

  const source = $derived(storyQuoteSource(attrs));
  const date = $derived(storyQuoteDate(attrs));
  const { author, place } = $derived(attrs);
  const placeShown = $derived(place !== null && place.name.trim() !== "");
  const facts = $derived(source.label !== null || placeShown || date !== null);
</script>

{#snippet dot()}
  <span class="shrink-0 text-muted-foreground/60" aria-hidden="true">·</span>
{/snippet}

<figure
  class="m-0 grid min-w-0 grid-cols-[2px_minmax(0,1fr)] gap-x-2.5"
  data-testid="public-story-quote"
  data-kind={attrs.kind}
>
  <div class="row-span-3 w-0.5 rounded-full bg-muted-foreground/35" aria-hidden="true"></div>
  <p
    class="col-start-2 flex h-4 min-w-0 items-center gap-1.5 text-xs italic leading-none text-muted-foreground"
  >
    <CornerUpRight class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="truncate">{m.editor_quote_fallback_label()}</span>
  </p>
  <blockquote
    class="col-start-2 mt-1 min-w-0 text-[15px] leading-[1.5] text-foreground/85 [&_.tiptapEditor]:[--tiptap-paragraph-leading:1.5]"
  >
    <MaybeStaticContent
      {content}
      type="story"
      config={READ_ONLY_RICH_TEXT_CONFIG}
      memoKey={`public-story-quote:${memoKey}`}
    />
  </blockquote>
  {#if facts}
    <figcaption
      class="col-start-2 mt-1.5 flex min-h-5 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-5 text-muted-foreground"
    >
      {#if source.glyph === "face" && author !== null}
        <span class="flex shrink-0" aria-hidden="true">
          <FacehashAvatar
            id={author.name}
            name={author.name}
            imageUrl={viewer?.resolveUrl(author.avatarUrl) ?? author.avatarUrl}
            sizes="16px"
            class="size-4"
          />
        </span>
      {:else if source.glyph !== "face"}
        <span
          class="flex size-4 shrink-0 items-center justify-center rounded-full bg-muted"
          aria-hidden="true"
        >
          {#if source.glyph === "call"}
            <Phone class="size-2.5" />
          {:else}
            <Video class="size-2.5" />
          {/if}
        </span>
      {/if}
      {#if source.label !== null}
        <span class="min-w-0 truncate font-medium text-foreground/75">{source.label}</span>
      {/if}
      {#if place !== null && placeShown}
        {#if source.label !== null}
          {@render dot()}
        {/if}
        <span class="min-w-0 truncate">
          {#if place.emoji}
            <span aria-hidden="true">{place.emoji}</span>
          {/if}
          {place.name}
        </span>
      {/if}
      {#if date !== null}
        {#if source.label !== null || placeShown}
          {@render dot()}
        {/if}
        <time class="shrink-0 whitespace-nowrap" datetime={attrs.at}>{date}</time>
      {/if}
    </figcaption>
  {/if}
</figure>
