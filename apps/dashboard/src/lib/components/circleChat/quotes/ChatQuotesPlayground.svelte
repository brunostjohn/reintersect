<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import {
    MaybeStaticContent,
    READ_ONLY_COMPACT_CONFIG,
    setCitationDataAdapter,
    settledQuery,
  } from "@reintersect/tiptap-svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import CircleChatEntry from "$lib/components/circleChat/chat/CircleChatEntry.svelte";
  import { ActorAvatar } from "$lib/components/identity";
  import ChatMessageBody from "./ChatMessageBody.svelte";
  import ChatSelectionHost from "./ChatSelectionHost.svelte";
  import { CITED_MESSAGES, QUOTE_SELECT, QUOTE_STREAM } from "./quoteStoryFixtures";

  interface Props {
    scene: "stream" | "select";
    theme?: StoryTheme;
  }

  interface Draft {
    readonly to: string;
    readonly content: ReadonlyArray<JSONContent>;
  }

  const { scene, theme }: Props = $props();

  setCitationDataAdapter({
    useCitationSource: (args) => settledQuery(CITED_MESSAGES.get(args().ref)),
  });

  let draft = $state.raw<Draft | null>(null);

  const quoteFrom = (row: ChatMessageRow) => (content: ReadonlyArray<JSONContent>) => {
    draft = { to: row.author.name, content };
  };
</script>

<ChatStoryProvider {theme} width="column">
  {#if scene === "stream"}
    <div class="flex w-full flex-col pb-6" data-quote-stream="">
      {#each QUOTE_STREAM as row, index (row.messageId)}
        <CircleChatEntry {row} previous={QUOTE_STREAM[index - 1]} mark="none" />
      {/each}
    </div>
  {:else}
    <ChatSelectionHost>
      <div class="flex w-full flex-col gap-4 px-4" data-quote-select="">
        {#each QUOTE_SELECT as row (row.messageId)}
          <div class="flex gap-3">
            <ActorAvatar identity={row.author.identity} sizes="32px" class="size-8 shrink-0" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold leading-5">{row.author.name}</p>
              <ChatMessageBody
                messageId={row.messageId}
                content={row.sourceContent}
                memoKey={`${row.messageId}:${row.updatedAt}`}
                onquote={quoteFrom(row)}
              />
            </div>
          </div>
        {/each}

        {#if draft}
          <section
            class="ml-11 flex max-w-md flex-col gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5"
            data-story-reply=""
          >
            <span class="text-xs font-medium text-muted-foreground">Replying to {draft.to}</span>
            <MaybeStaticContent
              content={{ type: "doc", content: [...draft.content] }}
              memoKey={`quote-draft:${JSON.stringify(draft.content)}`}
              type="comments"
              config={READ_ONLY_COMPACT_CONFIG}
              class="text-sm"
            />
          </section>
        {/if}
      </div>
    </ChatSelectionHost>
  {/if}
</ChatStoryProvider>
