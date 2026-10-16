<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import BlockFrame from "#svelte/nodes/blockUi/frame/block/BlockFrame.svelte";
  import Header from "#svelte/nodes/blockUi/frame/header/Header.svelte";
  import HeaderPart from "#svelte/nodes/blockUi/frame/header/HeaderPart.svelte";
  import Text from "#svelte/nodes/blockUi/text/text/Text.svelte";

  interface Props {
    title: string;
    summary: string;
    notice?: string;
  }

  const { title, summary, notice }: Props = $props();

  const body = $derived(summary.trim() === title.trim() ? "" : summary.trim());
</script>

<BlockFrame label={body || title}>
  <Header>
    <HeaderPart part="title">{title}</HeaderPart>
  </Header>
  {#if body}
    <Text>{body}</Text>
  {/if}
  {#if notice}
    <p
      class="notiptap m-0 flex items-start gap-1.5 text-xs leading-[1.4] text-muted-foreground"
      data-integration-block-notice
    >
      <span class="flex h-[1lh] shrink-0 items-center">
        <CircleAlert class="size-3.5" aria-hidden="true" />
      </span>
      <span class="min-w-0">{notice}</span>
    </p>
  {/if}
</BlockFrame>
