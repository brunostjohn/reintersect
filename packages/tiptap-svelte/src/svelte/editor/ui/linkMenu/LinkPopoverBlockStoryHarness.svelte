<script lang="ts">
  import { ExternalReference, ReferenceBlock } from "@reintersect/tiptap/isomorphic";
  import { Editor } from "@tiptap/core";
  import { Link } from "@tiptap/extension-link";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onMount } from "svelte";
  import LinkPopoverBlock from "./LinkPopoverBlock.svelte";

  interface Props {
    url: string;
    switchable?: boolean;
  }

  const { url, switchable = true }: Props = $props();

  let editor = $state<Editor>();
  let saved = $state("");

  onMount(() => {
    const instance = new Editor({
      extensions: [
        StarterKit.configure({ link: false }),
        Link,
        ExternalReference().baseNodeCreate(),
        ReferenceBlock().baseNodeCreate(),
      ],
      content: `<p><a href="${url}">${url}</a></p>`,
    });
    editor = instance;
    return () => instance.destroy();
  });

  const range = $derived(url && switchable ? { from: 1, to: 1 + url.length } : null);
</script>

<div class="flex max-w-full flex-col gap-3 p-4 text-foreground">
  {#if editor}
    <LinkPopoverBlock
      {url}
      {editor}
      {range}
      onClear={() => (saved = "Link cleared")}
      onClose={() => (saved = "Closed")}
      onSave={(next) => (saved = `Saved ${next}`)}
    />
  {/if}
  <p role="status" class="text-sm text-muted-foreground">{saved || "Nothing saved yet"}</p>
</div>
