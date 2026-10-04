import type { ChatImportWizardStep } from "$lib/components/chatImport/types";
import type { PlaythroughScreen } from "$lib/story/flows/FlowPlaythroughPanel.svelte";
import { Match } from "effect";
import {
  ACME_ORG,
  ACME_WORKSPACE,
  type FlowSpeed,
  type FlowWorld,
  type FlowWorldOptions,
  largeWorkspace,
  NO_FAILURES,
  type SlackStage,
} from "$lib/story/fakeBackend";

export type SlackScenario = "connect" | "export" | "large" | "chaos";

export type SlackScreen = "wizard" | "home" | "archive";

export const MAYA = {
  email: "maya@acme.com",
  firstName: "Maya",
  lastName: "Chen",
  org: ACME_ORG,
  offer: null,
} as const;

export const scenarioOptions = (
  scenario: SlackScenario,
  speed: FlowSpeed = "realistic",
): FlowWorldOptions => ({
  speed,
  seed: scenario === "large" ? largeWorkspace() : ACME_WORKSPACE,
  failures:
    scenario === "chaos"
      ? {
          proposalFailures: 2,
          circlesFailures: 1,
          expireFirstHandoff: true,
          rejectExportName: /photos/i,
        }
      : NO_FAILURES,
  onboarding: MAYA,
});

export const SLACK_PLAYTHROUGH_SCREENS: ReadonlyArray<PlaythroughScreen> = [
  { value: "connect", label: "Connect" },
  { value: "circles", label: "Circles" },
  { value: "partners", label: "Partners" },
  { value: "people", label: "People" },
  { value: "announce", label: "Announce" },
  { value: "extras", label: "Extras" },
  { value: "export", label: "History (upload)" },
  { value: "importing", label: "Home, importing" },
  { value: "done", label: "Home, done" },
  { value: "archive", label: "Circle archive" },
];

export const stageScreen = (stage: SlackStage | "archive"): SlackScreen =>
  Match.value(stage).pipe(
    Match.when("importing", () => "home" as const),
    Match.when("done", () => "home" as const),
    Match.when("archive", () => "archive" as const),
    Match.orElse(() => "wizard" as const),
  );

export const wizardStepFor = (stage: SlackStage): ChatImportWizardStep | undefined =>
  stage === "importing" || stage === "done" ? undefined : stage;

export const stageLine = (world: FlowWorld, screen: SlackScreen) => {
  const { fields } = world.slack;

  if (fields === null) return "No import yet";
  if (screen === "archive") return "Reading the archive";
  if (fields.status !== "active") return `Import ${fields.status}`;
  if (fields.snapshotStatus === "queued" || fields.snapshotStatus === "running") {
    return `Reading ${fields.sourceWorkspaceName ?? "Slack"}`;
  }
  if (fields.proposalStatus === "running" || fields.proposalStatus === "queued") {
    return "Grouping channels into circles";
  }
  if (fields.proposalStatus === "failed") return "Proposal failed";
  if (fields.messagesStatus === "running") return `${fields.messagesImported} messages in`;
  if (fields.filesStatus === "running")
    return `${fields.filesDownloaded} of ${fields.filesTotal} files`;

  return `Wizard step: ${fields.wizardStep}`;
};

const EXPORT_BYTES = 18 * 1024 * 1024;

export const sampleExportFile = (world: FlowWorld) =>
  new File(
    [new Uint8Array(EXPORT_BYTES)],
    `${world.slack.seed.teamName} Slack export Jun 22 2026 - Sep 20 2026.zip`,
    { type: "application/zip" },
  );

export const rejectedExportFile = () =>
  new File([new Uint8Array(3 * 1024 * 1024)], "Team photos 2026.zip", {
    type: "application/zip",
  });
