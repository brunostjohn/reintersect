<script lang="ts">
  import AuthorAvatar from "$lib/components/replica/base/AuthorAvatar.svelte";
  import { authorName, plainText, storyMessage } from "./entries";

  interface Props {
    replyTo: string;
    compact: boolean;
  }

  const { replyTo, compact }: Props = $props();

  const target = $derived(storyMessage(replyTo));
</script>

<div
  class={[
    "relative mb-1 flex h-4 min-w-0 items-center pl-11 text-[12px] leading-4 text-muted-foreground",
    !compact && "pr-52",
  ]}
  data-chat-reply-line=""
>
  <span
    aria-hidden="true"
    class="absolute left-4 top-2 h-3 w-6 rounded-tl-md border-l-[1.5px] border-t-[1.5px] border-muted-foreground/40"
  ></span>

  {#if target}
    <span class="flex min-w-0 items-center gap-1.5 rounded-sm">
      <AuthorAvatar author={target.author} size={16} />
      <span class="shrink-0 font-medium text-foreground/80">{authorName(target.author)}</span>
      <span class="min-w-0 truncate">{plainText(target)}</span>
    </span>
  {/if}
</div>
