<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import type { EmbedMenu, SocialEmbedTarget } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { embedPlayerUrl } from "@reintersect/effect/schema/embeds";
  import { cn } from "@reintersect/ui";
  import ReferenceBlockFrame from "#svelte/nodes/referenceBlock/ReferenceBlockFrame.svelte";
  import EmbedEditorHeader from "./EmbedEditorHeader.svelte";
  import EmbedFallback from "./EmbedFallback.svelte";
  import EmbedIframe from "./EmbedIframe.svelte";
  import EmbedSkeleton from "./EmbedSkeleton.svelte";
  import { embedStartHeight, rememberEmbedHeight } from "./embedHeights";
  import { embedFollowsAppTheme, SOCIAL_MEASURE_TIMEOUT_MS } from "./frame";
  import { documentTheme, nearViewport } from "./observers";
  import { EMBED_PROVIDER_NAMES } from "./providers";

  interface Props {
    target: SocialEmbedTarget;
    attrs: ExternalReferenceAttrs;
    details: WebReferenceDetails | undefined;
    title: string | undefined;
    editable: boolean;
    selected: boolean;
    interactive: boolean;
    menu?: EmbedMenu;
    fallback?: Snippet;
    class?: string;
  }

  const {
    target,
    attrs,
    details,
    title,
    editable,
    selected,
    interactive,
    menu,
    fallback,
    class: className,
  }: Props = $props();

  const COLUMN_CLASS = {
    x: "max-w-[550px]",
    instagram: "max-w-[540px]",
  } as const satisfies Record<SocialEmbedTarget["_tag"], string>;

  const IFRAME_CLASS = {
    x: "-left-px -top-px w-[calc(100%+2px)]",
    instagram: "left-0 top-0 w-full bg-white",
  } as const satisfies Record<SocialEmbedTarget["_tag"], string>;

  const PROVIDER_BORDER_CROP = { x: 2, instagram: 0 } as const satisfies Record<
    SocialEmbedTarget["_tag"],
    number
  >;

  let near = $state(false);
  let measured = $state<{ readonly src: string; readonly height: number }>();
  let timedOut = $state(false);

  const provider = $derived(EMBED_PROVIDER_NAMES[target._tag]);
  const theme = $derived(interactive && embedFollowsAppTheme(target) ? documentTheme() : "light");
  const src = $derived(embedPlayerUrl(target, { theme, autoplay: false }));
  const ready = $derived(measured?.src === src);
  const height = $derived(measured?.height ?? embedStartHeight(target, attrs.url));

  const resize = (next: number) => {
    measured = { src, height: next };
    rememberEmbedHeight(attrs.url, next);
  };

  $effect(() => {
    if (!(interactive && near) || ready) return;

    const timer = setTimeout(() => {
      timedOut = true;
    }, SOCIAL_MEASURE_TIMEOUT_MS);

    return () => clearTimeout(timer);
  });
</script>

{#if timedOut && !ready}
  <EmbedFallback
    {attrs}
    {details}
    {title}
    {selected}
    {fallback}
    provider={target._tag}
    class={className}
  />
{:else}
  <ReferenceBlockFrame
    {attrs}
    {selected}
    class={cn(COLUMN_CLASS[target._tag], className)}
    data-embed={target._tag}
  >
    {#if editable}
      <EmbedEditorHeader provider={target._tag} title={title ?? provider} {menu} />
    {/if}
    <div
      class="relative overflow-hidden"
      style:height="{height - PROVIDER_BORDER_CROP[target._tag]}px"
      {@attach interactive && nearViewport(() => (near = true))}
    >
      {#if interactive && near}
        {#key src}
          <EmbedIframe
            {target}
            {src}
            title={m.editor_references_embed_post_title({ provider })}
            lazy
            class={cn(
              "absolute rounded-xl transition-opacity duration-300 ease-out",
              IFRAME_CLASS[target._tag],
              ready ? "opacity-100" : "opacity-0",
            )}
            style="height: {height}px"
            onresize={resize}
          />
        {/key}
      {/if}
      <div
        class={cn(
          "absolute inset-0 transition-[opacity,visibility] duration-200 ease-out",
          ready && "invisible opacity-0",
        )}
        aria-hidden={ready}
      >
        <EmbedSkeleton provider={target._tag} layout="post" />
      </div>
    </div>
  </ReferenceBlockFrame>
{/if}
