import type { ChatImportChannelRow } from "$lib/components/chatImport/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  STORY_DISCORD_IMPORT_ID,
  storyDiscordImportRow,
} from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
import {
  discordConnectView,
  parseDiscordConnectFailure,
  takesOverWizard,
} from "./discordConnectView";

const NOTHING = {
  failure: Option.none(),
  redirecting: false,
  completing: false,
  exportImportId: Option.none(),
} as const;

const channel = (id: string, kind: ChatImportChannelRow["kind"]): ChatImportChannelRow => ({
  ...storyImportRow().channels[0],
  id,
  kind,
});

const CONNECTED = storyDiscordImportRow({ connectedAt: 1, wizardStep: "circles" });

describe("discordConnectView", () => {
  it("starts idle and shows the redirect once the bot install opens", () => {
    expect(discordConnectView({ ...NOTHING, row: null })).toEqual({ kind: "idle" });
    expect(discordConnectView({ ...NOTHING, row: null, redirecting: true })).toEqual({
      kind: "redirecting",
    });
  });

  it("reads the server while the handoff completes, before the row exists", () => {
    expect(discordConnectView({ ...NOTHING, row: undefined, completing: true })).toEqual({
      kind: "working",
      server: { organizationId: null, name: null, iconUrl: null },
      channelCount: 0,
      forumCount: 0,
      personCount: 0,
      proposalStatus: "idle",
    });
  });

  it("counts forums and media channels apart from the rest", () => {
    const row = storyDiscordImportRow({
      snapshotStatus: "running",
      channelCount: 5,
      personCount: 40,
      channels: [
        channel("general", "text"),
        channel("help", "forum"),
        channel("showcase", "media"),
        channel("lounge", "voice"),
        channel("news", "announcement"),
      ],
    });

    expect(discordConnectView({ ...NOTHING, row })).toMatchObject({
      kind: "working",
      server: { name: "Lumen Labs" },
      channelCount: 3,
      forumCount: 2,
      personCount: 40,
    });
  });

  it("shows the drop zone for archive imports", () => {
    expect(
      discordConnectView({
        ...NOTHING,
        row: null,
        exportImportId: Option.some(STORY_DISCORD_IMPORT_ID),
      }),
    ).toEqual({ kind: "export", importId: STORY_DISCORD_IMPORT_ID, failure: null });
    expect(
      discordConnectView({ ...NOTHING, row: storyDiscordImportRow({ source: "export" }) }),
    ).toEqual({ kind: "export", importId: STORY_DISCORD_IMPORT_ID, failure: null });
  });

  it("explains an export saved with rendered markdown", () => {
    const failed = { source: "export", status: "failed", failedStage: "export" } as const;

    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({ ...failed, failureCode: "exportMarkdownRendered" }),
      }),
    ).toMatchObject({ kind: "export", failure: "markdownRendered" });
    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({ ...failed, failureCode: "exportInvalid" }),
      }),
    ).toMatchObject({ kind: "export", failure: "invalid" });
    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({ ...failed, failureCode: "storageUnavailable" }),
      }),
    ).toMatchObject({ kind: "export", failure: "failed" });
  });

  it("asks to reconnect when the bot left or lacks Administrator", () => {
    const failed = { ...CONNECTED, status: "failed" } as const;

    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({
          ...failed,
          failedStage: "messages",
          failureCode: "botRemoved",
        }),
      }),
    ).toEqual({
      kind: "failed",
      failure: "botRemoved",
      serverName: "Lumen Labs",
      recovery: { kind: "reconnect", importId: STORY_DISCORD_IMPORT_ID },
    });
    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({ ...failed, failureCode: "missingPermissions" }),
      }),
    ).toMatchObject({ failure: "missingPermissions", recovery: { kind: "reconnect" } });
    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({ ...failed, failedStage: "oauth" }),
      }),
    ).toMatchObject({ failure: "failed", recovery: { kind: "reconnect" } });
  });

  it("retries a failed read of the server", () => {
    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({
          ...CONNECTED,
          status: "failed",
          failedStage: "snapshot",
          snapshotStatus: "failed",
        }),
      }),
    ).toMatchObject({
      kind: "failed",
      failure: "snapshot",
      recovery: { kind: "retry", importId: STORY_DISCORD_IMPORT_ID },
    });
  });

  it("leaves later failures to the later steps", () => {
    expect(
      discordConnectView({
        ...NOTHING,
        row: storyDiscordImportRow({ ...CONNECTED, status: "failed", failedStage: "files" }),
      }),
    ).toMatchObject({ kind: "connected" });
  });

  it("starts over from the install callback's failure", () => {
    expect(
      discordConnectView({
        ...NOTHING,
        row: null,
        failure: parseDiscordConnectFailure("missing_permissions"),
      }),
    ).toEqual({
      kind: "failed",
      failure: "missingPermissions",
      serverName: null,
      recovery: { kind: "begin" },
    });
  });

  it("shows the connected server", () => {
    expect(discordConnectView({ ...NOTHING, row: CONNECTED })).toMatchObject({
      kind: "connected",
      server: { name: "Lumen Labs" },
    });
  });
});

describe("parseDiscordConnectFailure", () => {
  it("maps the install callback outcomes", () => {
    expect(parseDiscordConnectFailure("denied")).toEqual(Option.some("denied"));
    expect(parseDiscordConnectFailure("expired")).toEqual(Option.some("expired"));
    expect(parseDiscordConnectFailure("missing_permissions")).toEqual(
      Option.some("missingPermissions"),
    );
    expect(parseDiscordConnectFailure("failed")).toEqual(Option.some("failed"));
    expect(parseDiscordConnectFailure("scope_missing")).toEqual(Option.none());
    expect(parseDiscordConnectFailure(null)).toEqual(Option.none());
  });
});

describe("takesOverWizard", () => {
  it("holds the wizard on connect while reading or failed", () => {
    expect(takesOverWizard({ kind: "idle" })).toBe(false);
    expect(
      takesOverWizard({
        kind: "failed",
        failure: "botRemoved",
        serverName: null,
        recovery: { kind: "reconnect", importId: "x" },
      }),
    ).toBe(true);
    expect(takesOverWizard({ kind: "export", importId: "x", failure: "markdownRendered" })).toBe(
      false,
    );
  });
});
