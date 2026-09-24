<script lang="ts">
  import type { ConnectorImportRow } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type { useGranolaConnect } from "./useGranolaConnect.svelte";
  import type { useWorkspaceIntegrationLinks } from "./useWorkspaceIntegrationLinks.svelte";
  import GranolaConnectDialog from "./GranolaConnectDialog.svelte";

  interface Props {
    granola: ReturnType<typeof useGranolaConnect>;
    links: ReturnType<typeof useWorkspaceIntegrationLinks>;
    importFor: (folderId: string) => ConnectorImportRow | undefined;
  }

  const { granola, links, importFor }: Props = $props();
</script>

<GranolaConnectDialog
  open={granola.open}
  step={granola.step}
  verifying={granola.verifying}
  keyError={granola.keyError}
  folders={granola.folders}
  foldersStatus={granola.foldersStatus}
  everything={links.granolaEverything}
  circles={links.circleOptions}
  choiceFor={links.granolaChoice}
  isSaving={links.isGranolaSaving}
  {importFor}
  historyDays={links.historyDays}
  paid={links.paid}
  onhistorydays={links.setHistoryDays}
  registering={granola.registering}
  syncOutcome={granola.syncOutcome}
  syncError={granola.syncError}
  onOpenChange={granola.setOpen}
  onVerify={(apiKey) => void granola.verify(apiKey)}
  onRetryFolders={() => void granola.loadFolders()}
  onChoose={links.chooseGranola}
  onContinue={() => granola.continueFromFolders(links.granolaLinked)}
  onRegister={() => void granola.register()}
  onDone={granola.finish}
/>
