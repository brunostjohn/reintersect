<script lang="ts">
  import CodeCells from "./CodeCells.svelte";

  interface Props {
    code: string;
  }

  const { code }: Props = $props();

  const rewriteManualCopy = (event: ClipboardEvent) => {
    event.clipboardData?.setData("text/plain", code);
    event.preventDefault();
  };
</script>
<div class="flex justify-center rounded-lg border bg-muted/30 p-4">
  <div class="select-all" oncopy={rewriteManualCopy} data-testid="device-code">
    <CodeCells {code} />
  </div>
</div>
