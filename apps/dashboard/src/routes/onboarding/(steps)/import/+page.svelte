<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import ImportSourceStep from "$lib/components/chatImport/picker/ImportSourceStep.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  const flow = useOnboardingFlow();

  useTitle((titleStore) => {
    titleStore.title = m.chat_import_picker_page_title();
  });
</script>

<ImportSourceStep providers={flow.importProviders} />
