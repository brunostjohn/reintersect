<script lang="ts">
  import { intAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import StaticImage from "@reintersect/tiptap-svelte/components/StaticImage";
  import { Option, Record } from "effect";

  interface Props {
    props: { readonly [name: string]: unknown };
  }

  const { props: attributes }: Props = $props();

  const viewer = useViewerContent();

  const assetId = $derived(stringAttr(attributes.assetId));
  const file = $derived(
    assetId === undefined
      ? undefined
      : Option.getOrUndefined(Record.get(viewer?.resources.files ?? {}, assetId)),
  );

  const src = $derived.by(() => {
    if (assetId !== undefined) return file === undefined ? undefined : assetId;

    const external = stringAttr(attributes.src);

    return external?.startsWith("https://") ? external : undefined;
  });

  let naturalWidth = $state<number>();
  let naturalHeight = $state<number>();

  const onNaturalSize = (loadedWidth: number, loadedHeight: number) => {
    naturalWidth = loadedWidth;
    naturalHeight = loadedHeight;
  };
</script>

{#if src !== undefined}
  <div class="my-3">
    <StaticImage
      {src}
      title={stringAttr(attributes.title) ?? file?.name}
      alt={stringAttr(attributes.alt) ?? ""}
      width={intAttr(attributes.width) ?? file?.width}
      height={intAttr(attributes.height) ?? file?.height}
      blurhash={stringAttr(attributes.blurhash)}
      {naturalWidth}
      {naturalHeight}
      {onNaturalSize}
    />
  </div>
{/if}
