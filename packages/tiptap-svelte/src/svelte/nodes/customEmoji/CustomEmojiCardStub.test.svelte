<script lang="ts">
  import type { CustomEmojiRecord, CustomEmojiSource } from "./adapter.ts";

  interface Props {
    record: CustomEmojiRecord;
    source: CustomEmojiSource;
    addedBy?: { id: string; name: string; imageUrl?: string } | null;
  }

  const { record, source, addedBy }: Props = $props();
</script>

<output
  data-emoji={record.name}
  data-source={source.name}
  data-added-by={addedBy?.name}
  data-added-by-image={addedBy?.imageUrl}
></output>
