<script lang="ts">
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { splitShortcodes } from "$lib/customEmoji/splitShortcodes";

  interface Props {
    text: string;
  }

  const { text }: Props = $props();

  const adapter = useOptionalCustomEmojiAdapter();

  const segments = $derived(splitShortcodes(text));
</script>

{#each segments as segment, index (index)}
  {#if segment.kind === "text"}
    {segment.text}
  {:else}
    {@const record = adapter?.byName(segment.name)}
    {#if record}
      <CustomEmojiImage
        src={record.src}
        srcset={record.srcset}
        sizes="24px"
        name={record.name}
        muted={record.deletedAt !== null}
      />
    {:else}
      :{segment.name}:
    {/if}
  {/if}
{/each}
