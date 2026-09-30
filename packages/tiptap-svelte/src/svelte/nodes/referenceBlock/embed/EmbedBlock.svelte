<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { EmbedTarget } from "@reintersect/effect/schema/embeds";
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import type { EmbedMenu } from "./types";
  import EmbedAudio from "./EmbedAudio.svelte";
  import EmbedSocial from "./EmbedSocial.svelte";
  import EmbedVideo from "./EmbedVideo.svelte";
  import { embedTitleOf, isAudioEmbed, isSocialEmbed, isVideoEmbed } from "./frame";

  interface Props {
    target: EmbedTarget;
    attrs: ExternalReferenceAttrs;
    details?: WebReferenceDetails;
    editable?: boolean;
    selected?: boolean;
    interactive?: boolean;
    menu?: EmbedMenu;
    fallback?: Snippet;
    class?: string;
  }

  const {
    target,
    attrs,
    details,
    editable = false,
    selected = false,
    interactive = true,
    menu,
    fallback,
    class: className,
  }: Props = $props();

  const title = $derived(embedTitleOf(attrs, details));
</script>

{#if isVideoEmbed(target)}
  <EmbedVideo
    {target}
    {attrs}
    {details}
    {title}
    {editable}
    {selected}
    {interactive}
    {menu}
    {fallback}
    class={className}
  />
{:else if isAudioEmbed(target)}
  <EmbedAudio
    {target}
    {attrs}
    {title}
    {editable}
    {selected}
    {interactive}
    {menu}
    class={className}
  />
{:else if isSocialEmbed(target)}
  <EmbedSocial
    {target}
    {attrs}
    {details}
    {title}
    {editable}
    {selected}
    {interactive}
    {menu}
    {fallback}
    class={className}
  />
{/if}
