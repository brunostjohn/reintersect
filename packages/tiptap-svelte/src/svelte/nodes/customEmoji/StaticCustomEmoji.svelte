<script lang="ts">
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";
  import { useOptionalCustomEmojiAdapter } from "./adapter.ts";

  interface Props {
    id: string | null;
    name: string | null;
    class?: string;
  }

  const { id, name, class: className }: Props = $props();

  const adapter = useOptionalCustomEmojiAdapter();
  const record = $derived(id ? adapter?.byId(id) : undefined);
</script>

{#if record}
  <span
    data-type="customEmoji"
    data-id={id}
    data-name={name}
    class={cn("custom-emoji-node", className)}
  >
    <CustomEmojiImage
      src={record.src}
      srcset={record.srcset}
      sizes="48px"
      name={record.name}
      muted={record.deletedAt !== null}
    />
  </span>
{:else}
  <span
    data-type="customEmoji"
    data-id={id}
    data-name={name}
    class={cn("custom-emoji-missing font-mono text-[0.9em] text-muted-foreground", className)}
    >:{name}:</span
  >
{/if}
