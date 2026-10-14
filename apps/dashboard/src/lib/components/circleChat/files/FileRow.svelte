<script lang="ts">
  import type { FileItem } from "./filesModel";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { chatMessagePath } from "@reintersect/effect/schema";
  import { Button, Timestamp } from "@reintersect/ui";
  import { formatFileSize } from "@reintersect/ui/file-preview";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import FileThumb from "./FileThumb.svelte";

  interface Props {
    item: FileItem;
    teamSlug: string;
    hrefFor: (postId: string) => string;
    showSharer?: boolean;
    showPlace?: boolean;
    onopen: (item: FileItem) => void;
    ondownload: (fileUploadId: string) => void;
  }

  const {
    item,
    teamSlug,
    hrefFor,
    showSharer = true,
    showPlace = true,
    onopen,
    ondownload,
  }: Props = $props();

  const interaction = useChatInteraction();

  const view = $derived(item.view);
  const place = $derived(showPlace ? item.place : null);
  const placeHref = $derived.by(() => {
    if (place === null) return null;
    if (place.kind === "chat") return chatMessagePath({ teamSlug, messageId: place.messageId });

    return hrefFor(place.postId);
  });
  const panePostId = $derived(place?.kind === "conversation" ? place.postId : undefined);
</script>

{#snippet dot()}
  <span aria-hidden="true">·</span>
{/snippet}

<div
  class="relative flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/40 has-[[data-file-open]:focus-visible]:bg-muted/40"
  data-file-row={item.type}
  data-file-id={item.id}
>
  <FileThumb {view} />

  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <button
      type="button"
      class="line-clamp-2 text-left text-[13px] font-medium leading-5 [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring disabled:cursor-default md:line-clamp-1"
      title={view.fileName}
      disabled={!view.downloadable}
      data-file-open=""
      onclick={() => onopen(item)}
    >
      {view.fileName}
    </button>

    {#if item.excerpt}
      <p class="mb-1.5 line-clamp-2 text-pretty text-xs leading-4 text-foreground/70">
        {item.excerpt}
      </p>
    {/if}

    <div
      class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-4 text-muted-foreground"
    >
      {#if showSharer}
        <span class="flex min-w-0 items-center gap-1.5">
          <ActorAvatar
            identity={item.sharedBy.identity}
            sizes="16px"
            class="size-4 shrink-0 rounded-full"
          />
          <span class="min-w-0">{item.sharedBy.name}</span>
        </span>
        {@render dot()}
      {/if}

      <Timestamp
        size="xs"
        time={item.sharedAt}
        format="compact"
        live={false}
        class="shrink-0 text-xs tabular-nums sm:text-xs"
      />
      {@render dot()}
      <span class="shrink-0 tabular-nums">{formatFileSize(view.fileSize)}</span>

      {#if place !== null && placeHref !== null}
        {@render dot()}
        <a
          href={placeHref}
          data-sveltekit-noscroll
          data-sveltekit-preload-data={panePostId === undefined ? undefined : "off"}
          data-sveltekit-keepfocus
          {@attach panePostId === undefined ? undefined : interaction.paneIntent?.attach({ postId: panePostId })}
          class="relative z-10 min-w-0 rounded-sm underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {#if place.kind === "conversation" && place.title !== null && place.titleSource === "machine"}
            <MachineText wrap class="text-xs leading-4">{place.title}</MachineText>
          {:else if place.kind === "conversation" && place.title !== null}
            {place.title}
          {:else if place.kind === "conversation"}
            {m.circle_chat_stream_action_open_conversation()}
          {:else}
            {m.circle_chat_views_files_in_chat()}
          {/if}
        </a>
      {/if}
    </div>
  </div>

  <Button
    variant="ghost"
    size="icon"
    class="relative z-10 size-8 shrink-0 text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-10"
    aria-label={m.common_actions_download_file({ fileName: view.fileName })}
    title={m.common_actions_download_file({ fileName: view.fileName })}
    disabled={!view.downloadable}
    onclick={() => ondownload(view.fileUploadId)}
  >
    <DownloadIcon class="size-4" aria-hidden="true" />
  </Button>
</div>
