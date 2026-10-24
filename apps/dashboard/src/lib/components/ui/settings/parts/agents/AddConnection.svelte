<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { DropdownContextMenu } from "@reintersect/ui";
  import ProviderDisplayName from "./ProviderDisplayName.svelte";
  import ProviderIcon from "./ProviderIcon.svelte";

  interface Props {
    provider: ModelProvider;
    onSelect: () => void;
  }

  const { provider, onSelect }: Props = $props();
</script>

<DropdownContextMenu.Item deferSelectUntilClosed {onSelect}>
  <span class="mr-2 flex shrink-0 items-center" aria-hidden="true"
    ><ProviderIcon {provider} /></span
  >
  <ProviderDisplayName {provider} />
</DropdownContextMenu.Item>
