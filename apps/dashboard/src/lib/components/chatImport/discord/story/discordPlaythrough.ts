// i18n-ignore-file: storybook playground

import type { FlowSpeed, FlowWorld, FlowWorldOptions } from "$lib/story/fakeBackend";
import type { PlaythroughScreen } from "$lib/story/flows/FlowPlaythroughPanel.svelte";
import { MAYA } from "$lib/components/chatImport/story/storyPlaythrough";

export type DiscordScenario = "bot" | "archive" | "chaos";

export const discordScenarioOptions = (
  scenario: DiscordScenario,
  speed: FlowSpeed = "realistic",
): FlowWorldOptions => ({
  speed,
  provider: "discord",
  discordFailures: {
    markdownRenderedFirstExport: scenario === "chaos",
    botRemovedDuringHistory: scenario === "chaos",
  },
  onboarding: MAYA,
});

export const DISCORD_PLAYTHROUGH_SCREENS: ReadonlyArray<PlaythroughScreen> = [
  { value: "connect", label: "Connect" },
  { value: "circles", label: "Circles" },
  { value: "people", label: "People" },
  { value: "announce", label: "Announce" },
  { value: "extras", label: "Extras" },
  { value: "export", label: "History" },
  { value: "importing", label: "History, reading" },
  { value: "done", label: "Done" },
];

export const discordStageLine = (world: FlowWorld) => {
  const { fields } = world.slack;

  if (fields === null) return "No import yet";
  if (fields.status === "failed") return `Failed: ${fields.failureCode ?? fields.failedStage}`;
  if (fields.status !== "active") return `Import ${fields.status}`;
  if (fields.snapshotStatus === "queued" || fields.snapshotStatus === "running") {
    return `Reading ${fields.sourceWorkspaceName ?? "the server"}`;
  }
  if (fields.proposalStatus === "running" || fields.proposalStatus === "queued") {
    return "Grouping channels into circles";
  }
  if (fields.messagesStatus === "running") {
    return `${fields.historyChannelsDone} of ${fields.historyChannelsTotal} channels read`;
  }
  if (fields.filesStatus === "running") {
    return `${fields.filesDownloaded} of ${fields.filesTotal} files`;
  }

  return `Wizard step: ${fields.wizardStep}`;
};

const EXPORT_BYTES = 4 * 1024 * 1024;

export const sampleDiscordExport = (world: FlowWorld) =>
  new File(
    [new Uint8Array(EXPORT_BYTES)],
    `${world.slack.seed.teamName} DiscordChatExporter export.zip`,
    { type: "application/zip" },
  );

export const sampleDiscordJson = () =>
  new File(
    [new Uint8Array(512 * 1024)],
    "Lumen Labs - Start here - general [1100000000000000201].json",
    { type: "application/json" },
  );

export const htmlDiscordExport = () =>
  new File([new Uint8Array(256 * 1024)], "Lumen Labs - general.html", { type: "text/html" });
