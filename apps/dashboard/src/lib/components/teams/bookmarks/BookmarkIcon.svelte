<script lang="ts">
  import type { BookmarkFavicon, BookmarkKind } from "./types";
  import Link from "@lucide/svelte/icons/link";
  import { ReactionKeyFromString } from "@reintersect/effect/schema";
  import {
    faviconSrc,
    faviconSrcset,
    useOptionalCustomEmojiAdapter,
  } from "@reintersect/tiptap-svelte";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";
  import { Option, Schema } from "effect";
  import { Folder, FolderOpen } from "lucide";
  import { MorphIcon } from "morphicons/svelte";

  interface Props {
    emoji: string | null;
    kind: BookmarkKind;
    favicon?: BookmarkFavicon | null;
    expanded?: boolean;
    class?: string;
  }

  const { emoji, kind, favicon = null, expanded = false, class: className }: Props = $props();

  const decodeEmoji = Schema.decodeOption(ReactionKeyFromString);
  const customEmojiAdapter = useOptionalCustomEmojiAdapter();

  const reactionKey = $derived(
    Option.getOrNull(Option.flatMap(Option.fromNullable(emoji), decodeEmoji)),
  );
  const unicodeEmoji = $derived(reactionKey?._tag === "unicode" ? reactionKey.emoji : null);
  const customRecord = $derived(
    reactionKey?._tag === "custom"
      ? customEmojiAdapter?.byId(reactionKey.customEmojiId)
      : undefined,
  );
  const liveCustomRecord = $derived(customRecord?.deletedAt === null ? customRecord : undefined);

  const faviconImage = $derived(
    kind === "link" && favicon !== null ? { faviconId: favicon.id, iconKey: favicon.key } : null,
  );
  let failedIconKey = $state<string | null>(null);
</script>

<span class={cn("flex size-6 shrink-0 items-center justify-center", className)} aria-hidden="true">
  {#if unicodeEmoji !== null}
    <span class="text-base leading-none">{unicodeEmoji}</span>
  {:else if liveCustomRecord}
    <CustomEmojiImage
      src={liveCustomRecord.src}
      srcset={liveCustomRecord.srcset}
      sizes="16px"
      name={liveCustomRecord.name}
      style="--emoji-size: 16px"
    />
  {:else if kind === "folder"}
    <MorphIcon
      icon={expanded ? FolderOpen : Folder}
      spring="snappy"
      class="size-4 text-muted-foreground"
    />
  {:else if faviconImage !== null && faviconImage.iconKey !== failedIconKey}
    <img
      src={faviconSrc({ ...faviconImage, size: 32 })}
      srcset={faviconSrcset(faviconImage)}
      alt=""
      class="size-4 rounded-[3px] object-contain"
      loading="lazy"
      onerror={() => (failedIconKey = faviconImage.iconKey)}
    >
  {:else}
    <Link class="size-4 text-muted-foreground" />
  {/if}
</span>
