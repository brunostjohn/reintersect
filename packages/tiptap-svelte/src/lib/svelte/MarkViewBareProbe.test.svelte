<script lang="ts">
  import type { MarkViewProps } from "@tiptap/core";

  const { mark }: MarkViewProps = $props();
</script>

<span class="probe-bare" data-probe-tone={mark.attrs.tone}></span>
