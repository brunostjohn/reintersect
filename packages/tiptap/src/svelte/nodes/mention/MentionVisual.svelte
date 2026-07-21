<script lang="ts">
  import { FacehashAvatar } from "@reintersect/ui";
  import { normalizeMentionType } from "./mentionType";
  import { useMentionAdapter } from "./searchContext";

  interface Props {
    id: string;
    itemType: string;
    text: string;
    imageUrl?: string | null;
    emoji?: string | null;
  }

  const { id, itemType, text, imageUrl, emoji }: Props = $props();
  const type = $derived(normalizeMentionType(itemType));
  const { imageResolver } = useMentionAdapter();
</script>

{#if type === "person"}
  <FacehashAvatar {id} name={text} imageUrl={imageResolver(imageUrl)} class="size-6 shrink-0" />
{:else if type === "circle"}
  <span
    class="bg-muted flex size-6 shrink-0 select-none items-center justify-center rounded-md text-sm"
    >{emoji ?? "#"}</span
  >
{:else if type === "post"}
  <span
    class="bg-muted flex size-6 shrink-0 select-none items-center justify-center rounded-md text-sm"
    >{emoji ?? "#"}</span
  >
{:else}
  <span
    class="bg-muted text-muted-foreground flex size-6 shrink-0 select-none items-center justify-center rounded-md text-xs font-semibold"
    >?</span
  >
{/if}
