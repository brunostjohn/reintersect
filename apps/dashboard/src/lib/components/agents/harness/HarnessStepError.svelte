<script lang="ts">
  interface Props {
    text: string;
  }

  const { text }: Props = $props();
</script>

<div class="bg-muted/30 rounded-md border px-3 py-2 text-xs" data-harness-step-error>
  <p class="text-muted-foreground font-mono break-words whitespace-pre-wrap">{text}</p>
</div>
