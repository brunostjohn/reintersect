<script lang="ts">
  import type { BookmarkKind } from "./types";
  import Link from "@lucide/svelte/icons/link";
  import { ReactionKeyFromString } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { Option, Schema } from "effect";
  import { Folder, FolderOpen } from "lucide";
  import { MorphIcon } from "morphicons/svelte";
  import { faviconUrl, hostnameOf } from "$lib/favicon";

  interface Props {
    emoji: string | null;
    href: string | null;
    kind: BookmarkKind;
    expanded?: boolean;
    class?: string;
  }

  const { emoji, href, kind, expanded = false, class: className }: Props = $props();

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

  const hostname = $derived(
    kind === "link" && href !== null ? Option.getOrNull(hostnameOf(href)) : null,
  );
  let failedHostname = $state<string | null>(null);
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
  {:else if hostname !== null && hostname !== failedHostname}
    <img
      src={faviconUrl(hostname)}
      alt=""
      class="size-4 rounded-[3px] object-contain"
      loading="lazy"
      referrerpolicy="no-referrer"
      onerror={() => (failedHostname = hostname)}
    >
  {:else}
    <Link class="size-4 text-muted-foreground" />
  {/if}
</span>
