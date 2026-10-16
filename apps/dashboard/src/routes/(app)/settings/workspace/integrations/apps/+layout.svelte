<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { IntegrationsPlatformGate } from "$lib/components/ui/settings/parts/organisation/integrations";

  const { children }: LayoutProps = $props();
</script>

<IntegrationsPlatformGate>{@render children()}</IntegrationsPlatformGate>
