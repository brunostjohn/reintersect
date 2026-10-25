<script lang="ts">
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { plainText, storyMessage } from "$lib/components/replica/pane/messages";
  import { PEOPLE } from "$lib/story/fixtures";

  interface Props {
    messageId: string;
    conversationTitle?: string;
  }

  const { messageId, conversationTitle }: Props = $props();

  const message = $derived(storyMessage(messageId));
  const author = $derived(
    message?.author.kind === "person" ? PEOPLE[message.author.person] : undefined,
  );
  const body = $derived(message === undefined ? "" : plainText(message.body));
</script>

<div class="flex items-center gap-2 px-4 pt-3 text-xs">
  <span class="shrink-0 font-medium text-muted-foreground">1 citation</span>
  {#if conversationTitle}
    <span class="ml-auto min-w-0 truncate text-muted-foreground/80">{conversationTitle}</span>
  {/if}
</div>

<div class="flex flex-col gap-0.5 px-1.5 pb-2.5 pt-2">
  <div class="relative flex gap-2.5 rounded-[9px] px-2.5 py-2">
    <div class="flex w-5 shrink-0 flex-col items-center">
      {#if author}
        <Avatar person={author} size={20} />
      {/if}
      <div class="mb-px mt-1.5 w-px flex-1 bg-muted-foreground/35"></div>
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex min-h-5 items-center gap-[7px] text-xs">
        <span class="min-w-0 truncate font-medium text-foreground/75">{author?.name ?? ""}</span>
      </div>
      <p class="mt-1">
        <span
          class="whitespace-pre-wrap break-words text-[13px] font-normal leading-[1.5] text-muted-foreground"
          >{body}</span
        >
      </p>
    </div>
  </div>
</div>
