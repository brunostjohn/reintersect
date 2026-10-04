<script lang="ts">
  import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
  import type { EmbedPosterImage } from "./poster";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Play from "@lucide/svelte/icons/play";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { FLOATING_SURFACE_CLASS } from "@reintersect/ui/video-player";
  import { Option } from "effect";
  import EmbedPosterPicture from "./EmbedPosterPicture.svelte";
  import EmbedProviderMark from "./EmbedProviderMark.svelte";
  import { firstLivePoster } from "./poster";
  import { EMBED_PROVIDER_TINTS } from "./providers";

  interface Props {
    provider: EmbedProvider;
    images: ReadonlyArray<EmbedPosterImage>;
    title: string;
    href: string;
    interactive: boolean;
    editable: boolean;
    busy: boolean;
    onplay?: () => void;
  }

  const { provider, images, title, href, interactive, editable, busy, onplay }: Props = $props();

  const image = $derived(Option.getOrUndefined(firstLivePoster(images)));
  const imageSrc = $derived(image?.src);
</script>

<div
  class="dark absolute inset-0 overflow-hidden bg-[#0d0d10] [background:radial-gradient(120%_95%_at_0%_0%,color-mix(in_oklab,var(--embed-tint)_46%,transparent),transparent_64%),radial-gradient(90%_90%_at_100%_100%,color-mix(in_oklab,var(--embed-tint)_24%,transparent),transparent_62%),#0d0d10]"
  style:--embed-tint={EMBED_PROVIDER_TINTS[provider]}
  data-embed-poster
>
  {#if image}
    {#key imageSrc}
      <EmbedPosterPicture {image} />
    {/key}
  {/if}
  <div
    aria-hidden="true"
    class="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent"
  ></div>
  <svelte:element
    this={interactive ? "button" : "span"}
    type={interactive ? "button" : undefined}
    aria-label={interactive ? m.editor_references_embed_play({ title }) : undefined}
    aria-busy={interactive && busy ? "true" : undefined}
    aria-hidden={interactive ? undefined : "true"}
    onclick={interactive ? onplay : undefined}
    class={cn(
      "group/play absolute inset-0 grid place-items-center outline-none",
      editable && "m-auto size-14 rounded-full",
      interactive && "cursor-pointer",
    )}
    data-embed-play
  >
    <span
      class={cn(
        FLOATING_SURFACE_CLASS,
        "pointer-events-none grid size-14 place-items-center text-primary transition-[transform,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/play:shadow-xl group-focus-visible/play:ring-2 group-focus-visible/play:ring-ring motion-safe:group-hover/play:-translate-y-0.5 motion-safe:group-active/play:translate-y-0 motion-safe:group-active/play:scale-95",
      )}
    >
      {#if busy}
        <LoaderCircle class="size-6 motion-safe:animate-spin" aria-hidden="true" />
      {:else}
        <Play class="size-6 translate-x-px fill-current" strokeWidth={1.5} aria-hidden="true" />
      {/if}
    </span>
  </svelte:element>
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    draggable="false"
    class={cn(
      FLOATING_SURFACE_CLASS,
      "absolute bottom-3 left-3 inline-flex h-7 max-w-[calc(100%-1.5rem)] items-center gap-1.5 pl-2 pr-3 text-[12.5px] font-medium leading-none text-primary no-underline transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    )}
    data-embed-source
  >
    <EmbedProviderMark {provider} tinted class="size-3.5" />
    <span class="min-w-0 truncate">{title}</span
    ><span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
  </a>
</div>
