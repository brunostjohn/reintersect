<script lang="ts">
  import { onMount, untrack } from "svelte";
  import DiscordConnectPanel from "$lib/components/chatImport/discord/connect/DiscordConnectPanel.svelte";
  import { MAYA } from "$lib/components/chatImport/story/storyPlaythrough";
  import ExportDropZone from "$lib/components/chatImport/upload/ExportDropZone.svelte";
  import { exportUploads } from "$lib/components/chatImport/upload/exportUploads.svelte";
  import { FlowWorld } from "$lib/story/fakeBackend";
  import { newImportFields } from "$lib/story/fakeBackend/slackRows";
  import FlowStoryProviders from "$lib/story/flows/FlowStoryProviders.svelte";
  import { sampleDiscordExport } from "./discordPlaythrough";

  interface Props {
    importId: string;
  }

  const { importId }: Props = $props();

  const storyImportId = untrack(() => importId);
  const world = new FlowWorld({ provider: "discord", onboarding: MAYA });
  const noop = () => undefined;

  world.slack.fields = { ...newImportFields(storyImportId, "export"), provider: "discord" };

  onMount(() =>
    exportUploads.add({
      importId: storyImportId,
      provider: "discord",
      files: [sampleDiscordExport(world)],
      serverParts: [],
    }),
  );
</script>

<FlowStoryProviders {world}>
  <div class="w-full max-w-xl bg-background p-4 text-foreground">
    <DiscordConnectPanel
      view={{ kind: "export", importId: storyImportId, failure: null }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    >
      {#snippet exportZone(id)}
        <ExportDropZone importId={id} provider="discord" />
      {/snippet}
    </DiscordConnectPanel>
  </div>
</FlowStoryProviders>
