<script lang="ts">
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";
  import { useRecapFaces } from "./recapFaces";

  type ImageStage = "srcset" | "src" | "face";

  interface Props {
    id: string;
    name: string;
    imageUrl: string | null | undefined;
    srcset?: string;
    sizes: string;
    class?: string;
  }

  const { id, name, imageUrl, srcset, sizes, class: className }: Props = $props();

  const faces = useRecapFaces();

  let stage = $state<ImageStage>("srcset");

  const faceId = $derived(faces?.(id));
  const avatarClass = $derived(
    cn("shrink-0 select-none rounded-full", className, "ring-1 ring-black/10 dark:ring-white/15"),
  );
</script>

{#if faceId === undefined}
  <FacehashAvatar {id} {name} {imageUrl} {srcset} {sizes} class={className} />
{:else if imageUrl && stage !== "face"}
  <img
    src={imageUrl}
    srcset={stage === "srcset" ? srcset : undefined}
    {sizes}
    alt=""
    decoding="async"
    class={cn(avatarClass, "object-cover")}
    onerror={() => {
      stage = stage === "srcset" && srcset !== undefined ? "src" : "face";
    }}
  >
{:else}
  <svg viewBox="0 0 100 100" aria-hidden="true" class={avatarClass}><use href="#{faceId}" /></svg>
{/if}
