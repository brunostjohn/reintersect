<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import DetailHeading from "./DetailHeading.svelte";
  import PrivateThreadRow from "./PrivateThreadRow.svelte";
  import VirtualRows from "./VirtualRows.svelte";
  import { useWorkbench } from "./workbench.svelte";

  const THREAD_ROW_PX = 52;

  const workbench = useWorkbench();
  const { draft } = workbench;

  const rows = $derived(
    Array.map(draft.overview.threads, (thread) => ({
      key: thread.channel.id,
      size: THREAD_ROW_PX,
      thread,
    })),
  );
</script>

<DetailHeading
  title={m.chat_import_nav_private_threads()}
  meta={m.chat_import_count_threads({ count: rows.length })}
  description={workbench.editable ? m.chat_import_private_threads_description() : undefined}
/>

<VirtualRows {rows} label={m.chat_import_nav_private_threads()} class="px-2">
  {#snippet row({ thread })}
    <PrivateThreadRow {thread} />
  {/snippet}
</VirtualRows>
