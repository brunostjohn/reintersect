<script lang="ts">
  import type { ActivitySourceMessage } from "./activitySource";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { cn, Timestamp } from "@reintersect/ui";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";

  interface Props {
    messages: ReadonlyArray<ActivitySourceMessage>;
    highlightId?: string | null;
  }

  const { messages, highlightId = null }: Props = $props();
</script>

<ol class="flex flex-col gap-0.5" data-cta-source-messages="">
  {#each messages as message (message.id)}
    {@const highlighted = message.id === highlightId}
    <li
      class={cn(
        "grid grid-cols-[24px_minmax(0,1fr)] gap-x-2.5 rounded-lg px-2 py-1.5",
        highlighted && "bg-primary/[0.06] ring-1 ring-inset ring-primary/25",
      )}
      data-cta-source-message={message.id}
      data-highlighted={highlighted ? "" : undefined}
      aria-current={highlighted ? "true" : undefined}
    >
      <ActorAvatar identity={message.identity} sizes="24px" class="mt-0.5 size-6" />
      <div class="flex min-w-0 flex-col gap-0.5">
        <div class="flex min-w-0 items-baseline gap-2 text-[13px] leading-5">
          <span class="truncate font-medium text-foreground">{message.name}</span>
          <Timestamp
            size="xs"
            time={message.at}
            live={false}
            class="inline shrink-0 tabular-nums text-muted-foreground"
          />
        </div>
        <div class="min-w-0 text-[13px] leading-5 text-foreground/90">
          <MaybeStaticContent
            content={message.content}
            memoKey={message.memoKey}
            type="posts"
            config={READ_ONLY_COMPACT_CONFIG}
            imageColumn={REPLY_IMAGE_COLUMN}
          />
        </div>
      </div>
    </li>
  {/each}
</ol>
