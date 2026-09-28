<script lang="ts">
  import type { ReplySearchResult } from "$lib/search/types";
  import { Command } from "@reintersect/ui";
  import ReplyRow from "./ReplyRow.svelte";

  interface Props {
    result: ReplySearchResult;
  }

  const { result }: Props = $props();
</script>

<Command.Root>
  <Command.List>
    <ReplyRow {result} onSelect={() => undefined} />
  </Command.List>
</Command.Root>
