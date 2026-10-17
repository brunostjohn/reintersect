<script lang="ts">
  import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
  import {
    MaybeStaticContent,
    READ_ONLY_COMPACT_CONFIG,
    READ_ONLY_TITLE_CONFIG,
    setRichContentInteractive,
  } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { Option, Schema } from "effect";
  import ShortcodeText from "$lib/components/ui/ShortcodeText.svelte";

  interface Props {
    plain: string;
    rich: unknown;
    type: "title" | "comments";
    memoKey: string;
    class?: string;
  }

  const { plain, rich, type, memoKey, class: className }: Props = $props();

  setRichContentInteractive(() => false);

  const richDocument = $derived(
    Option.getOrUndefined(Schema.decodeUnknownOption(JsonContentSchema)(rich)),
  );
  const config = $derived(type === "title" ? READ_ONLY_TITLE_CONFIG : READ_ONLY_COMPACT_CONFIG);
</script>

{#if richDocument}
  <div class={cn("notification-text notification-rich-text pointer-events-none", className)}>
    <MaybeStaticContent content={richDocument} {type} {config} {memoKey} />
  </div>
{:else}
  <p class={cn("notification-text", className)}><ShortcodeText text={plain} /></p>
{/if}

<style>
  .notification-text {
    --emoji-size: 1.2em;
  }

  .notification-rich-text > :global(div),
  .notification-rich-text :global(.tiptapEditor) {
    display: contents;
  }

  .notification-rich-text :global(p),
  .notification-rich-text :global(p.emoji-jumbo) {
    margin: 0;
    line-height: inherit;
  }

  .notification-rich-text :global(p.emoji-jumbo [data-type="emoji"]) {
    font-size: inherit;
    line-height: inherit;
  }

  .notification-rich-text :global(p.emoji-jumbo [data-type="customEmoji"]) {
    --emoji-size: 1.2em;
  }
</style>
