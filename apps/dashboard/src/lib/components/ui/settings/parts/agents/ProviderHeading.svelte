<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import ProviderDisplayName from "./ProviderDisplayName.svelte";
  import ProviderIcon from "./ProviderIcon.svelte";

  interface Props {
    provider: ModelProvider;
    labelId: string;
  }

  const { provider, labelId }: Props = $props();
</script>

<span class="flex h-5 shrink-0 items-center" aria-hidden="true"><ProviderIcon {provider} /></span>
<span id={labelId} class="min-w-0 flex-1 truncate text-left"
  ><ProviderDisplayName {provider} /></span
>
