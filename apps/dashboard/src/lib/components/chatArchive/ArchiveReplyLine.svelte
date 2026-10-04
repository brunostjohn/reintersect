<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ArchiveMessage } from "./archiveGrouping";
  import { m } from "@reintersect/copy/messages";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Effect, Fiber } from "effect";
  import { useZeroQuery } from "$lib/components/zero";
  import { useArchiveMessageIndex } from "./archiveMessageIndex.svelte";
  import { chatArchiveMessagePath } from "./archiveProvider";
  import { archiveMessageId, replySnippet } from "./archiveReplies";

  interface Props {
    message: ArchiveMessage;
    replyToSourceMessageId: string;
    circleSlug: string;
    provider: ChatImportProvider;
  }

  const { message, replyToSourceMessageId, circleSlug, provider }: Props = $props();

  const index = useArchiveMessageIndex();

  let hashedId = $state<string>();

  const loaded = $derived(
    index?.find({
      sourceChannelId: message.sourceChannelId,
      sourceMessageId: replyToSourceMessageId,
    }),
  );
  const targetQuery = useZeroQuery(() =>
    loaded === undefined && hashedId !== undefined
      ? queries.chatArchive.messageById({ circleSlug, id: hashedId })
      : undefined,
  );
  const target = $derived(loaded ?? targetQuery.current);
  const missing = $derived(loaded === undefined && targetQuery.notFound);
  const name = $derived(
    target?.author?.displayName ||
      target?.author?.realName ||
      m.chat_archive_former_member({ provider }),
  );
  const snippet = $derived(target ? replySnippet(target.plainText) : "");

  $effect(() => {
    if (loaded !== undefined) return;

    const fiber = Effect.runFork(
      archiveMessageId({
        importId: message.importId,
        sourceChannelId: message.sourceChannelId,
        sourceMessageId: replyToSourceMessageId,
      }).pipe(
        Effect.tap((id) =>
          Effect.sync(() => {
            hashedId = id;
          }),
        ),
      ),
    );

    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  });
</script>

<div
  class="relative mb-1 flex h-4 min-w-0 items-center pl-11 text-[12px] leading-4 text-muted-foreground"
>
  <span
    aria-hidden="true"
    class="absolute left-4 top-2 h-3 w-6 rounded-tl-md border-l-[1.5px] border-t-[1.5px] border-muted-foreground/40"
  ></span>

  {#if target}
    <a
      href={chatArchiveMessagePath({ slug: circleSlug, provider, messageId: target.id })}
      aria-label={m.chat_archive_reply_to({ name, snippet })}
      class="flex min-w-0 items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <FacehashAvatar
        id={target.author?.id ?? target.authorSourceUserId ?? target.id}
        {name}
        imageUrl={target.author?.avatarUrl ?? undefined}
        class="size-4 shrink-0 rounded-full"
      />
      <span class="shrink-0 font-medium text-foreground/80">{name}</span>
      <span class="min-w-0 truncate">{snippet}</span>
    </a>
  {:else}
    <span class="min-w-0 truncate">
      {missing ? m.chat_archive_reply_missing() : m.chat_archive_reply_pending()}
    </span>
  {/if}
</div>
