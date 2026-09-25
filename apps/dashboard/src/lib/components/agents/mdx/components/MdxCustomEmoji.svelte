<script lang="ts">
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const adapter = useOptionalCustomEmojiAdapter();

  const name = $derived(stringAttr(attributes.name) ?? "");
  const record = $derived(adapter?.byName(name));
</script>

{#if record}
  <CustomEmojiImage
    src={record.src}
    srcset={record.srcset}
    sizes="24px"
    name={record.name}
    muted={record.deletedAt !== null}
    style="--emoji-size: 1.2em"
  />
{:else}
  :{name}:
{/if}
