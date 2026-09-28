<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import SlackStep from "$lib/components/slackImport/wizard/SlackStep.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.slack_import_page_title();
  });
</script>

<SlackStep />
