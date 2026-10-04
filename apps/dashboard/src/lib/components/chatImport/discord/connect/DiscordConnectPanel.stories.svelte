<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordArchiveStory from "$lib/components/chatImport/discord/story/DiscordArchiveStory.svelte";
  import DiscordUploadingStory from "$lib/components/chatImport/discord/story/DiscordUploadingStory.svelte";
  import {
    STORY_DISCORD_IMPORT_ID,
    STORY_SERVER,
    storyDiscordExportPart,
    storyDiscordImportRow,
    workingView,
  } from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
  import { htmlDiscordExport } from "$lib/components/chatImport/discord/story/discordPlaythrough";
  import DiscordConnectPanel from "./DiscordConnectPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Connect panel",
    component: DiscordConnectPanel,
  });

  const ARCHIVE_ROW = storyDiscordImportRow({ source: "export" });

  const UPLOADED_ROW = storyDiscordImportRow({
    source: "export",
    exportParts: [
      storyDiscordExportPart("part-1", "inspecting"),
      storyDiscordExportPart("part-2", "uploaded", {
        fileName: "Lumen Labs - Community - help [1100000000000000301].json",
        sizeBytes: 2_400_000,
      }),
    ],
  });

  const MARKDOWN_ROW = storyDiscordImportRow({
    id: `${STORY_DISCORD_IMPORT_ID}-markdown`,
    source: "export",
    status: "failed",
    failedStage: "export",
    failureCode: "exportMarkdownRendered",
    exportParts: [
      storyDiscordExportPart("part-1", "failed", {
        importId: `${STORY_DISCORD_IMPORT_ID}-markdown`,
        failureCode: "exportMarkdownRendered",
      }),
    ],
  });

  const INVALID_ROW = storyDiscordImportRow({
    id: `${STORY_DISCORD_IMPORT_ID}-invalid`,
    source: "export",
  });
</script>

<script lang="ts">
  const noop = () => undefined;
</script>

<Story asChild name="Idle">
  <div class="w-[560px]">
    <DiscordConnectPanel view={{ kind: "idle" }} onUploadInstead={noop} onConnectInstead={noop} />
  </div>
</Story>

<Story asChild name="Redirecting">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{ kind: "redirecting" }}
      busy
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Reading the server">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={workingView({ server: { organizationId: null, name: null, iconUrl: null } })}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Reading, channels and forums in">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={workingView({ channelCount: 10, forumCount: 3 })}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Reading, people in">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={workingView({ channelCount: 10, forumCount: 3, personCount: 214 })}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Connected">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{ kind: "connected", server: STORY_SERVER }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Connected without an icon">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{ kind: "connected", server: { ...STORY_SERVER, iconUrl: null } }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Denied">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{ kind: "failed", failure: "denied", serverName: null, recovery: { kind: "begin" } }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Timed out">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{ kind: "failed", failure: "expired", serverName: null, recovery: { kind: "begin" } }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Missing Administrator">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{
        kind: "failed",
        failure: "missingPermissions",
        serverName: null,
        recovery: { kind: "begin" },
      }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Bot removed">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{
        kind: "failed",
        failure: "botRemoved",
        serverName: "Lumen Labs",
        recovery: { kind: "reconnect", importId: STORY_DISCORD_IMPORT_ID },
      }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Reading failed">
  <div class="w-[560px]">
    <DiscordConnectPanel
      view={{
        kind: "failed",
        failure: "snapshot",
        serverName: "Lumen Labs",
        recovery: { kind: "retry", importId: STORY_DISCORD_IMPORT_ID },
      }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Archive upload, empty">
  <div class="w-[592px]">
    <DiscordArchiveStory row={ARCHIVE_ROW} />
  </div>
</Story>

<Story asChild name="Archive upload, uploading">
  <div class="w-[592px]">
    <DiscordUploadingStory importId="import-discord-uploading" />
  </div>
</Story>

<Story asChild name="Archive upload, uploaded">
  <div class="w-[592px]">
    <DiscordArchiveStory row={UPLOADED_ROW} />
  </div>
</Story>

<Story asChild name="Archive upload, invalid file">
  <div class="w-[592px]">
    <DiscordArchiveStory row={INVALID_ROW} files={[htmlDiscordExport()]} />
  </div>
</Story>

<Story asChild name="Archive upload, rendered markdown">
  <div class="w-[592px]">
    <DiscordArchiveStory row={MARKDOWN_ROW} failure="markdownRendered" />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <DiscordConnectPanel view={{ kind: "idle" }} onUploadInstead={noop} onConnectInstead={noop} />
  </div>
</Story>

<Story asChild name="Phone width, archive upload">
  <div class="w-[375px]">
    <DiscordArchiveStory row={ARCHIVE_ROW} />
  </div>
</Story>
