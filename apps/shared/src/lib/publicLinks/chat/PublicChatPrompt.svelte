<script lang="ts">
  import type { PublicChatTurnSchema } from "@reintersect/effect/types/publicLink";
  import type { JSONContent } from "@tiptap/core";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import { READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";
  import PublicChatAttachments from "./PublicChatAttachments.svelte";

  interface Props {
    turn: Extract<typeof PublicChatTurnSchema.Encoded, { readonly _tag: "user" }>;
    showAuthor: boolean;
  }

  const { turn, showAuthor }: Props = $props();

  const viewer = useViewerContent();

  const content: JSONContent = $derived(turn.content);
  const hasText = $derived((content.content?.length ?? 0) > 0);
</script>

{#snippet body(bubbleClass: string, attachmentsClass: string)}
  {#if hasText}
    <MaybeStaticContent
      {content}
      type="agentPrompt"
      config={READ_ONLY_COMPACT_CONFIG}
      memoKey={turn.id}
      class={cn("rounded-3xl bg-muted px-5 py-2.5 text-primary", bubbleClass)}
    />
  {/if}
  {#if turn.fileIds.length > 0}
    <PublicChatAttachments fileIds={turn.fileIds} class={attachmentsClass} />
  {/if}
{/snippet}

<div class="flex w-full min-w-0 flex-col items-end gap-1" data-chat-prompt>
  {#if showAuthor}
    <span class="mr-14 max-w-[75%] truncate text-[11px] text-muted-foreground">
      {turn.author.name}
    </span>
    <div class="flex w-full items-start justify-end gap-2">
      <div
        class="flex min-w-0 max-w-[calc(85%-2rem)] flex-col items-end gap-2 sm:max-w-[calc(75%-2rem)]"
      >
        {@render body("", "w-full")}
      </div>
      <div class="flex max-h-12 items-center self-stretch" aria-hidden="true">
        <FacehashAvatar
          id={turn.author.id}
          name={turn.author.name}
          imageUrl={viewer?.resolveUrl(turn.author.avatarUrl) ?? turn.author.avatarUrl}
          sizes="24px"
          class="size-6 shrink-0"
        />
      </div>
    </div>
  {:else}
    <div class="flex w-full flex-col items-end gap-2">
      {@render body("max-w-[85%] sm:max-w-[75%]", "w-full max-w-[85%] sm:max-w-[75%]")}
    </div>
  {/if}
</div>
