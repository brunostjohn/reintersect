<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { Dropdown } from "@reintersect/ui";
  import ProviderDisplayName from "./ProviderDisplayName.svelte";
  import ProviderIcon from "./ProviderIcon.svelte";

  interface Props {
    provider: ModelProvider;
    onSelect: () => void;
  }

  const { provider, onSelect }: Props = $props();
</script>

<Dropdown.Item {onSelect}>
  <ProviderIcon {provider} class="mr-2" />
  <ProviderDisplayName {provider} />
</Dropdown.Item>
