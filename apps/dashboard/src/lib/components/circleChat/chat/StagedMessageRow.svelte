<script module lang="ts">
  const TEXT_ACTION_CLASS =
    "rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
</script>

<script lang="ts">
  import type { StagedUploads } from "@reintersect/database/browser";
  import type { StagedRowState, StagedTileUpload } from "$lib/components/chatSurface/staged/types";
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import { cn, Dropdown } from "@reintersect/ui";
  import { Array } from "effect";
  import ChatMessageBody from "$lib/components/circleChat/quotes/ChatMessageBody.svelte";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import ChatDaySeparator from "./ChatDaySeparator.svelte";
  import ChatReplyLine from "./ChatReplyLine.svelte";
  import ChatTimestamp from "./ChatTimestamp.svelte";
  import StagedUploadTiles from "./StagedUploadTiles.svelte";

  interface Props {
    row: ChatMessageRow;
    uploads: StagedUploads;
    grouped: boolean;
    day: boolean;
    now?: number;
    status?: StagedRowState;
    uploadOf: (localId: string) => StagedTileUpload | undefined;
    ondelete: () => void;
    onretry: () => void;
  }

  const {
    row,
    uploads,
    grouped,
    day,
    now,
    status = "uploading",
    uploadOf,
    ondelete,
    onretry,
  }: Props = $props();

  let menuOpen = $state(false);

  const memoKey = $derived(`${row.messageId}:${row.updatedAt}`);
  const stopped = $derived(
    status === "notSent" || status === "failed" || status === "failedElsewhere",
  );
  const stoppedLabel = $derived(
    status === "failedElsewhere"
      ? m.circle_chat_stream_staged_not_sent_elsewhere()
      : m.circle_chat_stream_staged_not_sent(),
  );
  const hasMemo = $derived(Array.some(uploads, ({ kind }) => kind === "voice"));
  const handsOffToMemo = $derived(status === "uploading" || status === "publishing");
</script>

<div class="relative" data-chat-staged={row.messageId}>
  {#if day}
    <ChatDaySeparator at={row.createdAt} {now} />
  {/if}

  <div class="group/staged-row relative isolate" data-chat-own="">
    <div class={cn("block px-4 pb-0.5", grouped ? "pt-0.5" : "pt-2")}>
      {#if row.replyTo}
        <ChatReplyLine target={row.replyTo} class="lg:pr-52" />
      {/if}

      <div class="flex gap-3">
        <div class="relative w-8 shrink-0">
          {#if !grouped}
            <ActorAvatar identity={row.author.identity} sizes="32px" class="size-8" presence />
          {/if}
        </div>

        <div class="min-w-0 flex-1">
          {#if !grouped}
            <div class="flex min-w-0 items-center gap-2">
              <p class="truncate text-sm font-semibold leading-5">{row.author.name}</p>
              <span class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
                <ActorChip identity={row.author.identity} size="row" />
                <ChatTimestamp time={row.createdAt} live={false} class="shrink-0" />
              </span>
            </div>
          {/if}

          {#if row.content}
            <div class="min-w-0 break-words">
              <ChatMessageBody
                messageId={row.messageId}
                content={row.content}
                {memoKey}
                gif={row.isGif}
              />
            </div>
          {/if}

          <StagedUploadTiles
            {uploads}
            {uploadOf}
            spinning={status === "uploading" || status === "publishing"}
            faded={stopped}
            reserveSummary={handsOffToMemo}
            class="mt-1.5"
          />

          {#if status === "queued"}
            <p
              class={cn(
                "flex items-center gap-1.5 text-xs leading-5 text-muted-foreground",
                hasMemo ? "mt-3 min-h-6" : "mt-1",
              )}
              role="status"
              data-staged-status="queued"
            >
              <LoaderCircle
                class="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {m.circle_chat_stream_staged_queued()}
            </p>
          {:else if stopped}
            <p
              class="mt-1 flex items-start gap-2 text-xs leading-4"
              role="status"
              data-staged-status={status}
            >
              <span class="inline-flex items-start gap-1.5 text-destructive dark:text-red-400">
                <CircleAlert class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                {stoppedLabel}
              </span>
              {#if status === "failed"}
                <button type="button" class={TEXT_ACTION_CLASS} onclick={onretry}>
                  {m.common_actions_try_again()}
                </button>
              {/if}
              <button type="button" class={TEXT_ACTION_CLASS} onclick={ondelete}>
                {m.common_actions_delete()}
              </button>
            </p>
          {/if}
        </div>
      </div>
    </div>

    {#if status === "uploading" || status === "publishing"}
      <span class="sr-only" role="status">{m.circle_chat_stream_staged_uploading()}</span>
    {/if}

    {#if status !== "publishing"}
      <div
        class={cn(
          "absolute right-4 top-1.5 transition-opacity group-hover/staged-row:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
          menuOpen ? "opacity-100" : "opacity-0",
        )}
      >
        <Dropdown.Root bind:open={menuOpen}>
          <Dropdown.Trigger>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                class="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-muted data-[state=open]:text-foreground max-md:size-8"
                aria-label={m.common_a11y_more_options()}
              >
                <Ellipsis class="size-4" />
              </button>
            {/snippet}
          </Dropdown.Trigger>
          <Dropdown.Content align="end" sideOffset={4} class="min-w-36">
            <Dropdown.Item
              class="gap-2 text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-red-400 dark:data-[highlighted]:text-red-400"
              onSelect={ondelete}
            >
              <Trash class="size-4" />
              {m.common_actions_delete()}
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Root>
      </div>
    {/if}
  </div>
</div>
