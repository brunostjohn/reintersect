<script lang="ts">
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { Match } from "effect";

  interface Props {
    emoji: string;
    sizePx: number;
  }

  const { emoji, sizePx }: Props = $props();

  const customEmojiAdapter = useOptionalCustomEmojiAdapter();

  const reactionKey = $derived(decodeReactionKey(emoji));
  const record = $derived(
    Match.value(reactionKey).pipe(
      Match.tag("unicode", () => undefined),
      Match.tag("custom", ({ customEmojiId }) => customEmojiAdapter?.byId(customEmojiId)),
      Match.exhaustive,
    ),
  );
</script>

{#if record}
  <CustomEmojiImage
    src={record.src}
    srcset={record.srcset}
    sizes="{sizePx}px"
    name={record.name}
    style="--emoji-size: {sizePx}px"
    muted={record.deletedAt !== null}
  />
{:else if reactionKey._tag === "custom"}
  <span class="font-mono text-xs text-muted-foreground">:?:</span>
{:else}
  <span class="leading-none" style:font-size="{sizePx}px">{emoji}</span>
{/if}
