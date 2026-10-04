<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import SlackStep from "$lib/components/chatImport/wizard/SlackStep.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.chat_import_page_title();
  });
</script>

<SlackStep />
