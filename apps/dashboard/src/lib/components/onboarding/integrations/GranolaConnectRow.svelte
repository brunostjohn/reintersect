<script lang="ts">
  import GranolaConnectFlow from "$lib/components/ui/settings/parts/organisation/integrations/GranolaConnectFlow.svelte";
  import { useGranolaConnect } from "$lib/components/ui/settings/parts/organisation/integrations/useGranolaConnect.svelte";
  import { useWorkspaceIntegrationLinks } from "$lib/components/ui/settings/parts/organisation/integrations/useWorkspaceIntegrationLinks.svelte";
  import { granolaLinkSummary } from "./granolaLinkSummary";
  import IntegrationConnectRow from "./IntegrationConnectRow.svelte";

  const granola = useGranolaConnect();
  const links = useWorkspaceIntegrationLinks(
    () => granola.folders,
    () => "Granola",
  );

  const importFor = links.importFor("Granola");
  const summary = $derived(
    links.linksComplete && links.circleLinksComplete("Granola")
      ? granolaLinkSummary({
          workspaceLinks: links.workspaceLinksFor("Granola"),
          circleLinks: links.circleLinksFor("Granola"),
        })
      : undefined,
  );
</script>

<GranolaConnectFlow {granola} {links} {importFor} />
<IntegrationConnectRow provider="Granola" connectedDetail={summary} onsetup={granola.start} />
