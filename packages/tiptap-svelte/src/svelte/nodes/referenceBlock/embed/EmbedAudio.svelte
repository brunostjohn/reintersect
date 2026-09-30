<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { AudioEmbedTarget, EmbedMenu } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { embedFixedHeight, embedPlayerUrl } from "@reintersect/effect/schema/embeds";
  import { cn } from "@reintersect/ui";
  import ReferenceBlockFrame from "#svelte/nodes/referenceBlock/ReferenceBlockFrame.svelte";
  import EmbedEditorHeader from "./EmbedEditorHeader.svelte";
  import EmbedIframe from "./EmbedIframe.svelte";
  import EmbedSkeleton from "./EmbedSkeleton.svelte";
  import { EMBED_AUDIO_MIN_HEIGHT, embedFollowsAppTheme } from "./frame";
  import { documentTheme, nearViewport } from "./observers";
  import { EMBED_PROVIDER_NAMES } from "./providers";

  interface Props {
    target: AudioEmbedTarget;
    attrs: ExternalReferenceAttrs;
    title: string | undefined;
    editable: boolean;
    selected: boolean;
    interactive: boolean;
    menu?: EmbedMenu;
    class?: string;
  }

  const {
    target,
    attrs,
    title,
    editable,
    selected,
    interactive,
    menu,
    class: className,
  }: Props = $props();

  let near = $state(false);
  let loadedKey = $state<string>();

  const provider = $derived(EMBED_PROVIDER_NAMES[target._tag]);
  const height = $derived(embedFixedHeight(target) ?? EMBED_AUDIO_MIN_HEIGHT);
  const theme = $derived(interactive && embedFollowsAppTheme(target) ? documentTheme() : "light");
  const src = $derived(embedPlayerUrl(target, { theme, autoplay: false }));
  const loaded = $derived(loadedKey === src);
</script>

<ReferenceBlockFrame {attrs} {selected} class={className} data-embed={target._tag}>
  {#if editable}
    <EmbedEditorHeader provider={target._tag} title={title ?? provider} {menu} />
  {/if}
  <div
    class="relative"
    style:height="{height}px"
    {@attach interactive && nearViewport(() => (near = true))}
  >
    <div
      class={cn(
        "absolute inset-0 transition-[opacity,visibility] duration-200 ease-out",
        loaded && "invisible opacity-0",
      )}
      aria-hidden={loaded}
    >
      <EmbedSkeleton provider={target._tag} layout="player" {title} />
    </div>
    {#if interactive && near}
      {#key src}
        <EmbedIframe
          {target}
          {src}
          title={m.editor_references_embed_player_title({ provider })}
          lazy
          class={cn(
            "absolute inset-0 size-full rounded-xl transition-opacity duration-300 ease-out",
            loaded ? "opacity-100" : "opacity-0",
          )}
          onload={() => (loadedKey = src)}
        />
      {/key}
    {/if}
  </div>
</ReferenceBlockFrame>
