<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { Tooltip } from "bits-ui";
  import TableBar from "./TableBar.svelte";

  interface Props {
    editor: Editor;
  }

  const { editor }: Props = $props();
</script>

<Tooltip.Provider>
  <TableBar {editor} />
</Tooltip.Provider>
