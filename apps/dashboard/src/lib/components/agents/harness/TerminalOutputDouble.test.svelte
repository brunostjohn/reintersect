<script lang="ts">
  interface Props {
    output?: string;
  }

  const { output = "" }: Props = $props();
</script>

<pre data-terminal-output>{output}</pre>
