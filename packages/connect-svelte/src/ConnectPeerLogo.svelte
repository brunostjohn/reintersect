<script lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
  import { cn } from "@reintersect/ui/utils";
  import FaceImage from "./FaceImage.svelte";

  interface Props {
    id: string;
    organizationId?: string | null;
    name: string;
    avatarUrl: string | null;
    class?: string;
    fallbackClass?: string;
  }

  const { id, organizationId, name, avatarUrl, class: className, fallbackClass }: Props = $props();

  const TILE_RADIUS = "rounded-[20%]";

  const fill = $derived(
    getColor(DEFAULT_COLORS, stringHash(organizationId ?? id) % DEFAULT_COLORS.length),
  );
  const initials = $derived(name.slice(0, 2).toUpperCase());
</script>

<FaceImage src={avatarUrl} label={name} class={cn(className, TILE_RADIUS)}>
  {#snippet fallback()}
    <span
      class={cn(
        "flex size-full items-center justify-center font-medium text-white",
        fallbackClass,
        "rounded-[inherit]",
      )}
      style:background-color={fill}
    >
      {initials}
    </span>
  {/snippet}
</FaceImage>
