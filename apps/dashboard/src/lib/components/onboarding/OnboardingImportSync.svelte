<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();
  const chatImport = useZeroQuery(() =>
    flow.importProviders.length > 0 && flow.flow === "owner"
      ? queries.chatImports.current({})
      : undefined,
  );

  $effect(() => {
    flow.syncChatImport({ invitedCount: chatImport.current?.invitedCount ?? 0 });
  });
</script>
