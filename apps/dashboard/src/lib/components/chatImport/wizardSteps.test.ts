import type { ChatImportRow } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  clampStep,
  connectView,
  failureFromErrorTag,
  nextStep,
  parseConnectFailure,
  parseWizardStep,
  previousStep,
  resumeStep,
  segmentPosition,
  wizardSegment,
} from "./wizardSteps";

const BASE_ROW: ChatImportRow = {
  id: "import-1",
  organizationId: "org-1",
  activeOrganizationId: "org-1",
  createdByMemberId: "member-1",
  provider: "slack",
  source: "oauth",
  status: "active",
  wizardStep: "connect",
  sourceWorkspaceId: null,
  sourceWorkspaceName: null,
  sourceWorkspaceDomain: null,
  sourceEmailDomain: null,
  sourceWorkspaceIconUrl: null,
  connectedAt: null,
  tokenRevokedAt: null,
  windowDays: 90,
  windowStartAt: null,
  windowEndAt: null,
  includeBookmarks: true,
  includePins: true,
  includeEmoji: true,
  includeMemory: true,
  circlesConfirmedAt: null,
  peopleConfirmedAt: null,
  announcedAt: null,
  slackBotConnected: true,
  optionsConfirmedAt: null,
  snapshotStatus: "idle",
  proposalStatus: "idle",
  extrasStatus: "idle",
  messagesStatus: "idle",
  filesStatus: "idle",
  memoryStatus: "idle",
  circlesStatus: "idle",
  probeStatus: "idle",
  circlesConfirmedByMemberId: null,
  extrasCursor: null,
  followUpsScheduledAt: null,
  activitySweptAt: null,
  activitySweepPages: null,
  channelCount: 0,
  personCount: 0,
  invitedCount: 0,
  messagesImported: 0,
  threadsImported: 0,
  repliesImported: 0,
  conversationsPromoted: 0,
  channelsFolded: 0,
  filesTotal: 0,
  filesDownloaded: 0,
  filesSkipped: 0,
  filesFailed: 0,
  filesBytes: 0,
  bookmarksImported: 0,
  customEmojiCount: 0,
  customEmojiImported: 0,
  customEmojiSkipped: 0,
  memoryUnitsPlanned: 0,
  memoryUnitsDone: 0,
  memoriesImported: 0,
  keepExport: true,
  huddleTranscriptCount: 0,
  groupDmCount: 0,
  dmMessagesImported: 0,
  dmConversationsImported: 0,
  avatarsImported: 0,
  logoAppliedAt: null,
  joinToken: null,
  joinLinkDisabledAt: null,
  joinedCount: 0,
  botLeftAt: null,
  historyChannelsTotal: 0,
  historyChannelsDone: 0,
  historyChannelsFailed: 0,
  announcementPermalink: null,
  detectedIntegrations: [],
  failedStage: null,
  failureCode: null,
  rateLimitedUntil: null,
  filesNextRunAt: null,
  filesEstimatedEndAt: null,
  messagesStartedAt: null,
  completedAt: null,
  dismissedAt: null,
  historyMode: "archive",
  chatMessagesMaterialized: 0,
  structureStatus: "idle",
  structureSpentUsd: 0,
  structureMessagesTotal: 0,
  structureMessagesDone: 0,
  structureConversations: 0,
  structureStep: 0,
  structureStartedAt: null,
  structureCompletedAt: null,
  createdAt: 0,
  updatedAt: 0,
  groups: [],
  channels: [],
  exportParts: [],
  sharedTeams: [],
};

const IDLE_OPTIONS = {
  row: null,
  failure: Option.none(),
  redirecting: false,
  completing: false,
  exportImportId: Option.none(),
};

describe("parseWizardStep", () => {
  it("accepts known steps only", () => {
    expect(parseWizardStep("people")).toEqual(Option.some("people"));
    expect(parseWizardStep("nope")).toEqual(Option.none());
    expect(parseWizardStep(null)).toEqual(Option.none());
  });
});

describe("clampStep", () => {
  it("keeps a url step at or before the import's step", () => {
    expect(clampStep(Option.some("circles"), "people")).toBe("circles");
    expect(clampStep(Option.some("people"), "people")).toBe("people");
  });

  it("falls back to the import's step when the url runs ahead or is missing", () => {
    expect(clampStep(Option.some("extras"), "circles")).toBe("circles");
    expect(clampStep(Option.none(), "announce")).toBe("announce");
  });
});

describe("resumeStep", () => {
  it("starts at connect without an import", () => {
    expect(resumeStep(null)).toBe("connect");
    expect(resumeStep(undefined)).toBe("connect");
  });

  it("follows the import's step", () => {
    expect(resumeStep({ ...BASE_ROW, wizardStep: "announce" })).toBe("announce");
    expect(
      resumeStep({ ...BASE_ROW, status: "failed", failedStage: "files", wizardStep: "export" }),
    ).toBe("export");
  });

  it("returns to circles when creating them failed, from any later step", () => {
    const circlesFailed = {
      ...BASE_ROW,
      status: "failed" as const,
      failedStage: "circles" as const,
      circlesStatus: "failed" as const,
    };

    expect(resumeStep({ ...circlesFailed, wizardStep: "people" })).toBe("circles");
    expect(resumeStep({ ...circlesFailed, wizardStep: "extras" })).toBe("circles");
    expect(resumeStep({ ...circlesFailed, wizardStep: "export" })).toBe("circles");
    expect(clampStep(Option.some("people"), resumeStep(circlesFailed))).toBe("circles");
  });

  it("keeps the Partners step, which shows the failure and its retry itself", () => {
    const circlesFailed = {
      ...BASE_ROW,
      status: "failed" as const,
      failedStage: "circles" as const,
      circlesStatus: "failed" as const,
      wizardStep: "partners" as const,
    };

    expect(resumeStep(circlesFailed)).toBe("partners");
    expect(clampStep(Option.some("partners"), resumeStep(circlesFailed))).toBe("partners");
  });

  it("moves on again once the retry reactivates the import", () => {
    const retried = {
      ...BASE_ROW,
      wizardStep: "people" as const,
      circlesStatus: "queued" as const,
    };

    expect(resumeStep(retried)).toBe("people");
  });
});

describe("previousStep", () => {
  it("walks back one step and stops at connect", () => {
    expect(previousStep("people", false)).toEqual(Option.some("circles"));
    expect(previousStep("connect", false)).toEqual(Option.none());
  });

  it("walks back through partners only when the import offers it", () => {
    expect(previousStep("people", true)).toEqual(Option.some("partners"));
    expect(previousStep("partners", true)).toEqual(Option.some("circles"));
    expect(previousStep("partners", false)).toEqual(Option.some("circles"));
  });
});

describe("nextStep", () => {
  it("skips partners when no shared channel kept a circle of its own", () => {
    expect(nextStep("circles", false)).toEqual(Option.some("people"));
    expect(nextStep("circles", true)).toEqual(Option.some("partners"));
    expect(nextStep("partners", true)).toEqual(Option.some("people"));
    expect(nextStep("done", true)).toEqual(Option.none());
  });
});

describe("segmentPosition", () => {
  it("counts done as the last segment", () => {
    expect(segmentPosition("connect")).toBe(0);
    expect(segmentPosition("export")).toBe(5);
    expect(segmentPosition("done")).toBe(5);
  });

  it("keeps partners on the circles segment", () => {
    expect(segmentPosition("partners")).toBe(segmentPosition("circles"));
    expect(segmentPosition("people")).toBe(2);
    expect(Option.map(wizardSegment("partners"), ({ step }) => step)).toEqual(
      Option.some("circles"),
    );
    expect(wizardSegment("done")).toEqual(Option.none());
  });
});

describe("parseConnectFailure", () => {
  it("maps the callback codes", () => {
    expect(parseConnectFailure("denied")).toEqual(Option.some("denied"));
    expect(parseConnectFailure("enterprise_unsupported")).toEqual(
      Option.some("enterpriseUnsupported"),
    );
    expect(parseConnectFailure("scope_missing")).toEqual(Option.some("scopeMissing"));
    expect(parseConnectFailure("other")).toEqual(Option.none());
    expect(parseConnectFailure(null)).toEqual(Option.none());
  });
});

describe("failureFromErrorTag", () => {
  it("names handoff and workspace failures", () => {
    expect(failureFromErrorTag("SlackOAuthHandoffInvalidError")).toBe("expired");
    expect(failureFromErrorTag("ChatImportWorkspaceMismatchError")).toBe("mismatch");
    expect(failureFromErrorTag("GenericError")).toBe("failed");
  });
});

describe("connectView", () => {
  it("is idle without an import", () => {
    expect(connectView(IDLE_OPTIONS)).toEqual({ kind: "idle" });
  });

  it("redirects first", () => {
    expect(connectView({ ...IDLE_OPTIONS, redirecting: true })).toEqual({ kind: "redirecting" });
  });

  it("shows real counts while the snapshot runs", () => {
    const row = {
      ...BASE_ROW,
      snapshotStatus: "running" as const,
      sourceWorkspaceName: "Acme",
      channelCount: 42,
      personCount: 17,
    };

    expect(connectView({ ...IDLE_OPTIONS, row })).toEqual({
      kind: "working",
      organizationId: "org-1",
      teamName: "Acme",
      teamIconUrl: null,
      channelCount: 42,
      personCount: 17,
      proposalStatus: "idle",
      source: "oauth",
      activitySwept: false,
    });
  });

  it("reports the activity sweep once it lands", () => {
    const row = { ...BASE_ROW, snapshotStatus: "running" as const, activitySweptAt: 1 };

    expect(connectView({ ...IDLE_OPTIONS, row })).toMatchObject({
      kind: "working",
      source: "oauth",
      activitySwept: true,
    });
  });

  it("carries the export source while an export snapshot runs", () => {
    const row = { ...BASE_ROW, source: "export" as const, snapshotStatus: "running" as const };

    expect(connectView({ ...IDLE_OPTIONS, row })).toMatchObject({
      kind: "working",
      source: "export",
      activitySwept: false,
    });
  });

  it("works while the handoff completes before any row arrives", () => {
    expect(connectView({ ...IDLE_OPTIONS, completing: true })).toEqual({
      kind: "working",
      organizationId: null,
      teamName: null,
      teamIconUrl: null,
      channelCount: 0,
      personCount: 0,
      proposalStatus: "idle",
      source: "oauth",
      activitySwept: false,
    });
  });

  it("names the team as soon as the connection lands, before the snapshot starts", () => {
    const row = {
      ...BASE_ROW,
      connectedAt: 1,
      snapshotStatus: "queued" as const,
      sourceWorkspaceName: "Acme",
    };

    expect(connectView({ ...IDLE_OPTIONS, row })).toMatchObject({
      kind: "working",
      teamName: "Acme",
      teamIconUrl: null,
    });
  });

  it("fails on a failed snapshot or an early failed stage", () => {
    const snapshotFailed = { ...BASE_ROW, snapshotStatus: "failed" as const };
    const oauthFailed = { ...BASE_ROW, status: "failed" as const, failedStage: "oauth" as const };

    expect(connectView({ ...IDLE_OPTIONS, row: snapshotFailed })).toEqual({
      kind: "failed",
      failure: "failed",
    });
    expect(connectView({ ...IDLE_OPTIONS, row: oauthFailed })).toEqual({
      kind: "failed",
      failure: "failed",
    });
  });

  it("shows the callback failure", () => {
    expect(connectView({ ...IDLE_OPTIONS, failure: Option.some("denied") })).toEqual({
      kind: "failed",
      failure: "denied",
    });
  });

  it("shows the drop zone for export imports", () => {
    expect(connectView({ ...IDLE_OPTIONS, exportImportId: Option.some("import-2") })).toEqual({
      kind: "export",
      importId: "import-2",
    });
    expect(connectView({ ...IDLE_OPTIONS, row: { ...BASE_ROW, source: "export" } })).toEqual({
      kind: "export",
      importId: "import-1",
    });
  });

  it("prefers the export path over an earlier connect failure", () => {
    const oauthFailed = { ...BASE_ROW, status: "failed" as const, failedStage: "oauth" as const };

    expect(
      connectView({
        ...IDLE_OPTIONS,
        failure: Option.some("denied"),
        exportImportId: Option.some("import-2"),
      }),
    ).toEqual({ kind: "export", importId: "import-2" });
    expect(
      connectView({
        ...IDLE_OPTIONS,
        row: oauthFailed,
        exportImportId: Option.some("import-1"),
      }),
    ).toEqual({ kind: "export", importId: "import-1" });
    expect(
      connectView({
        ...IDLE_OPTIONS,
        row: { ...BASE_ROW, source: "export" },
        failure: Option.some("expired"),
      }),
    ).toEqual({ kind: "export", importId: "import-1" });
  });

  it("confirms a finished connection", () => {
    const row = { ...BASE_ROW, connectedAt: 1, snapshotStatus: "completed" as const };

    expect(connectView({ ...IDLE_OPTIONS, row })).toEqual({
      kind: "connected",
      organizationId: "org-1",
      teamName: null,
      teamIconUrl: null,
    });
  });
});
