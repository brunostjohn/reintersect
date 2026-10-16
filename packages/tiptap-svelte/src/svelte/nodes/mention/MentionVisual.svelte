<script lang="ts">
  import { BlobatarAvatar, FacehashAvatar, ReintersectMarkAvatar } from "@reintersect/ui";
  import AppMentionMark from "./AppMentionMark.svelte";
  import { normalizeMentionType } from "./mentionType";

  interface Props {
    id: string;
    itemType: string;
    text: string;
    imageUrl?: string | null;
    emoji?: string | null;
  }

  const { id, itemType, text, imageUrl, emoji }: Props = $props();

  const type = $derived(normalizeMentionType(itemType));
</script>

{#if type === "person"}
  <FacehashAvatar {id} name={text} {imageUrl} class="size-6 shrink-0" />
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
{:else if type === "agentConversation"}
  <span class="flex size-6 shrink-0 items-center justify-center">
    <BlobatarAvatar
      {id}
      animate="hover"
      class="size-8 [@media(hover:hover)]:group-hover/mention:[&_.mo-root]:[--mo-amp:1] [@media(hover:hover)]:group-hover/mention:[--blobatar-play:running]"
    />
  </span>
{:else if type === "reintersect"}
  <ReintersectMarkAvatar class="size-6" />
{:else if type === "app"}
  <AppMentionMark installId={id} {imageUrl} size="row" />
{:else}
  <span
    class="bg-muted text-muted-foreground flex size-6 shrink-0 select-none items-center justify-center rounded-md text-xs font-semibold"
    >?</span
  >
{/if}
