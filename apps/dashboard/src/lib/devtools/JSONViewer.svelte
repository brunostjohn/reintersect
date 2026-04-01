<script lang="ts">
  import "@andypf/json-viewer";

  interface Props {
    data: unknown;
  }

  const { data }: Props = $props();

  let ref = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const jsonViewer = document.createElement("andypf-json-viewer");
    jsonViewer.id = "json";
    // @ts-expect-error - this is a custom element
    jsonViewer.collapsed = true;
    // @ts-expect-error - this is a custom element
    jsonViewer.indent = 1;
    // @ts-expect-error - this is a custom element
    jsonViewer.showDataTypes = true;
    // @ts-expect-error - this is a custom element
    jsonViewer.theme = "monokai";
    // @ts-expect-error - this is a custom element
    jsonViewer.showToolbar = true;
    // @ts-expect-error - this is a custom element
    jsonViewer.showSize = true;
    // @ts-expect-error - this is a custom element
    jsonViewer.showCopy = true;
    // @ts-expect-error - this is a custom element
    jsonViewer.expandIconType = "square";
    // @ts-expect-error - this is a custom element
    jsonViewer.data = data;

    ref?.appendChild(jsonViewer);

    return () => {
      ref?.removeChild(jsonViewer);
    };
  });
</script>

<div bind:this={ref}></div>
