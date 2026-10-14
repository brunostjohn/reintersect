import type { ExportZipContents } from "#testing/index";
import { FileSystem } from "@effect/platform";
import { NodeFileSystem } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { openZipArchive } from "@reintersect/chat-import/zip";
import { Effect, Exit, Option } from "effect";
import { writeExportZip } from "#testing/index";
import { ExportManifestMissingError } from "./errors.ts";
import { readExportManifest } from "./manifest.ts";

const readManifest = (contents: ExportZipContents) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const directory = yield* fs.makeTempDirectoryScoped();
    const path = `${directory}/export.zip`;

    yield* writeExportZip({ path, contents });

    const archive = yield* openZipArchive(path);

    return yield* readExportManifest(archive);
  }).pipe(Effect.provide(NodeFileSystem.layer));

const PART_ONE: ExportZipContents = {
  channels: [
    {
      id: "C1",
      name: "general",
      created: 1_700_000_000,
      is_general: true,
      members: ["U1", "U2"],
      topic: { value: "" },
      purpose: { value: "Everyone" },
      unknown_field: { nested: true },
    },
    { id: "C2", name: "incident-db", is_archived: true, topic: null },
    { name: "missing-id" },
  ],
  groups: [{ id: "G1", name: "leadership", members: ["U1"] }],
  users: [
    {
      id: "U1",
      team_id: "T1",
      name: "ada",
      real_name: "Ada Lovelace",
      is_admin: true,
      tz: "Europe/London",
      profile: {
        email: " Ada@Example.com ",
        display_name: "ada",
        title: "Engineer",
        image_72: "https://avatars.example/72.png",
        image_192: "https://avatars.example/192.png",
      },
    },
    { id: "U2", name: "bot", is_bot: true, profile: { real_name: "Deploy Bot", team: "T1" } },
    { id: "U3", name: "guest", is_restricted: true, deleted: true, team_id: "T2" },
  ],
  dayFiles: [
    { folder: "general", date: "2026-09-02", messages: [] },
    { folder: "general", date: "2026-08-30", messages: [] },
    { folder: "leadership", date: "2026-09-01", messages: [] },
    { folder: "D0123456789", date: "2026-09-10", messages: [] },
    { folder: "mpdm-ada--grace-1", date: "2026-09-11", messages: [] },
  ],
  extraEntries: [
    { name: "dms.json", content: "[]" },
    { name: "canvases/F1.json", content: "{}" },
  ],
};

describe("readExportManifest", () => {
  it.scoped("reads channels, private groups, people and day files", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest(PART_ONE);

      expect(manifest.channels).toEqual([
        {
          sourceChannelId: "C1",
          name: "general",
          topic: "",
          purpose: "Everyone",
          memberCount: 2,
          memberSourceIds: ["U1", "U2"],
          isArchived: false,
          isPrivate: false,
          isGeneral: true,
          createdAt: new Date(1_700_000_000_000),
          kind: "text",
          categoryName: null,
          sourceParentId: null,
          sharedWithTeamIds: [],
          looksShared: false,
        },
        {
          sourceChannelId: "C2",
          name: "incident-db",
          topic: "",
          purpose: "",
          memberCount: null,
          memberSourceIds: [],
          isArchived: true,
          isPrivate: false,
          isGeneral: false,
          createdAt: null,
          kind: "text",
          categoryName: null,
          sourceParentId: null,
          sharedWithTeamIds: [],
          looksShared: false,
        },
        {
          sourceChannelId: "G1",
          name: "leadership",
          topic: "",
          purpose: "",
          memberCount: 1,
          memberSourceIds: ["U1"],
          isArchived: false,
          isPrivate: true,
          isGeneral: false,
          createdAt: null,
          kind: "text",
          categoryName: null,
          sourceParentId: null,
          sharedWithTeamIds: [],
          looksShared: false,
        },
      ]);

      expect(manifest.people[0]).toEqual({
        sourceUserId: "U1",
        teamId: "T1",
        displayName: "ada",
        realName: "Ada Lovelace",
        username: null,
        title: "Engineer",
        email: "ada@example.com",
        avatarUrl: "https://avatars.example/192.png",
        isBot: false,
        isDeleted: false,
        isGuest: false,
        isAdmin: true,
        tz: "Europe/London",
      });
      expect(manifest.people[1]).toMatchObject({
        displayName: "Deploy Bot",
        isBot: true,
        teamId: "T1",
      });
      expect(manifest.people[2]).toMatchObject({ isGuest: true, isDeleted: true, email: null });
      expect(manifest.sourceWorkspaceIds).toEqual(["T1", "T2"]);
      expect(manifest.newestDate).toEqual(Option.some("2026-09-02"));
      expect([...manifest.dayFilesByFolder.keys()].sort()).toEqual(["general", "leadership"]);
      expect(manifest.dayFilesByFolder.get("general")?.map((dayFile) => dayFile.date)).toEqual([
        "2026-08-30",
        "2026-09-02",
      ]);
    }),
  );

  it.scoped("reads who may post in a channel when the export says so", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        ...PART_ONE,
        channels: [
          { id: "C1", name: "announcements", is_read_only: true },
          {
            id: "C2",
            name: "news",
            properties: { posting_restricted_to: { type: ["admin"], user: [] } },
          },
          {
            id: "C3",
            name: "releases",
            properties: { posting_restricted_to: { type: [], user: ["U1"] } },
          },
          { id: "C4", name: "open", properties: { posting_restricted_to: { type: [], user: [] } } },
          { id: "C5", name: "unknown", properties: {} },
        ],
        groups: [],
      });

      expect(
        manifest.channels.map(({ name, postingRestricted }) => [name, postingRestricted]),
      ).toEqual([
        ["announcements", true],
        ["news", true],
        ["releases", true],
        ["open", false],
        ["unknown", undefined],
      ]);
    }),
  );

  it.scoped("orders team ids by how many people belong to each team", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        channels: [{ id: "C1", name: "general" }],
        users: [
          { id: "U1", name: "partner", team_id: "TCONNECT" },
          { id: "U2", name: "ada", team_id: "THOME" },
          { id: "U3", name: "grace", profile: { team: "THOME" } },
          { id: "U4", name: "linus", team_id: "THOME" },
          { id: "U5", name: "other", team_id: "TCONNECT" },
        ],
      });

      expect(manifest.sourceWorkspaceIds).toEqual(["THOME", "TCONNECT"]);
    }),
  );

  it.scoped("counts bot, workflow and app bot users as bots but keeps app installers human", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        channels: [{ id: "C1", name: "general" }],
        users: [
          { id: "U1", name: "ada", is_app_user: true, profile: { bot_id: "" } },
          { id: "U2", name: "standup", is_workflow_bot: true },
          { id: "U3", name: "github", profile: { bot_id: "B1", api_app_id: "A1" } },
          { id: "U4", name: "deploy", is_bot: true },
          { id: "USLACKBOT", name: "slackbot", is_bot: false },
        ],
      });

      expect(manifest.people.map(({ sourceUserId, isBot }) => [sourceUserId, isBot])).toEqual([
        ["U1", false],
        ["U2", true],
        ["U3", true],
        ["U4", true],
        ["USLACKBOT", true],
      ]);
    }),
  );

  it.scoped("marks channels shared with another Slack workspace", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        channels: [
          { id: "C1", name: "general" },
          { id: "C2", name: "partner-launch" },
          { id: "C3", name: "ext-agency" },
        ],
        users: [
          { id: "U1", name: "ada", team_id: "THOME" },
          { id: "U2", name: "grace", team_id: "THOME" },
        ],
        dayFiles: [
          {
            folder: "general",
            date: "2026-09-01",
            messages: [{ ts: "1", user: "U1", user_team: "THOME", source_team: "THOME" }],
          },
          {
            folder: "partner-launch",
            date: "2026-09-01",
            messages: [
              { ts: "1", user: "U1", user_team: "THOME", source_team: "THOME" },
              { ts: "2", user: "U9", user_team: "TPARTNER", source_team: "TPARTNER" },
            ],
          },
          {
            folder: "partner-launch",
            date: "2026-09-02",
            messages: [
              { ts: "3", user: "U8", user_profile: { team: "TOTHER" } },
              { ts: "4", user: "U9", user_team: "TPARTNER", source_team: "THOME" },
            ],
          },
        ],
        extraEntries: [{ name: "ext-agency/2026-09-02.json", content: '{"not":"an array"}' }],
      });

      expect(
        manifest.channels.map(({ name, sharedWithTeamIds, looksShared }) => ({
          name,
          sharedWithTeamIds,
          looksShared,
        })),
      ).toEqual([
        { name: "general", sharedWithTeamIds: [], looksShared: false },
        {
          name: "partner-launch",
          sharedWithTeamIds: ["TOTHER", "TPARTNER"],
          looksShared: true,
        },
        { name: "ext-agency", sharedWithTeamIds: [], looksShared: true },
      ]);
      expect(manifest.sourceWorkspaceIds).toEqual(["THOME"]);
    }),
  );

  it.scoped("uses the most common message team when people carry no team", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        channels: [
          { id: "C1", name: "general" },
          { id: "C2", name: "random" },
          { id: "C3", name: "vendors" },
        ],
        users: [{ id: "U1", name: "ada" }],
        dayFiles: [
          { folder: "general", date: "2026-09-01", messages: [{ ts: "1", user_team: "THOME" }] },
          { folder: "random", date: "2026-09-01", messages: [{ ts: "1", user_team: "THOME" }] },
          {
            folder: "vendors",
            date: "2026-09-01",
            messages: [
              { ts: "1", user_team: "THOME" },
              { ts: "2", user_team: "TVENDOR" },
            ],
          },
        ],
      });

      expect(manifest.channels.map(({ sharedWithTeamIds }) => sharedWithTeamIds)).toEqual([
        [],
        [],
        ["TVENDOR"],
      ]);
    }),
  );

  it.scoped("finds an export nested in a wrapper folder", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({ ...PART_ONE, root: "Acme Slack export/" });

      expect(manifest.channels).toHaveLength(3);
      expect(manifest.dayFilesByFolder.get("general")?.[0]?.entryName).toBe(
        "Acme Slack export/general/2026-08-30.json",
      );
    }),
  );

  it.scoped("treats a Free or Pro export without workspace files as empty", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        channels: [{ id: "C1", name: "general" }],
        users: [{ id: "U1", name: "ada" }],
        dayFiles: [{ folder: "general", date: "2026-09-01", messages: [] }],
      });

      expect(manifest.directMessages).toEqual([]);
      expect(manifest.groupDmCount).toBe(0);
      expect(manifest.huddleTranscriptCount).toBe(0);
      expect(manifest.integrationLogs).toEqual([]);
      expect(manifest.dmDayFilesById.size).toBe(0);
    }),
  );

  it.scoped("reads one to one direct messages, their day files and group DM counts", () =>
    Effect.gen(function* () {
      const manifest = yield* readManifest({
        ...PART_ONE,
        root: "Acme Slack export/",
        extraEntries: [],
        dms: [
          { id: "D0123456789", members: ["U1", "U2"], created: 1_700_000_000 },
          { id: "D0SELF00001", members: ["U1", "U1"] },
          { id: "D0BROKEN001", members: ["U1"] },
          { id: "D0NOMEMBERS" },
        ],
        mpims: [
          { id: "G1", name: "mpdm-ada--grace--linus-1", members: ["U1", "U2", "U3"] },
          { id: "G2", name: "mpdm-ada--grace-1", members: ["U1", "U2"] },
          { name: "missing-id" },
        ],
        dayFiles: [
          ...(PART_ONE.dayFiles ?? []),
          { folder: "D0123456789", date: "2026-09-08", messages: [] },
        ],
      });

      expect(manifest.directMessages).toEqual([
        {
          sourceDmId: "D0123456789",
          memberSourceIds: ["U1", "U2"],
          createdAt: new Date(1_700_000_000_000),
        },
      ]);
      expect(manifest.groupDmCount).toBe(2);
      expect([...manifest.dmDayFilesById.keys()]).toEqual(["D0123456789"]);
      expect(manifest.dmDayFilesById.get("D0123456789")).toEqual([
        {
          folder: "D0123456789",
          date: "2026-09-08",
          entryName: "Acme Slack export/D0123456789/2026-09-08.json",
        },
        {
          folder: "D0123456789",
          date: "2026-09-10",
          entryName: "Acme Slack export/D0123456789/2026-09-10.json",
        },
      ]);
      expect(manifest.dayFilesByFolder.has("D0123456789")).toBe(false);
      expect(manifest.dayFilesByFolder.has("mpdm-ada--grace-1")).toBe(false);
      expect(manifest.newestDate).toEqual(Option.some("2026-09-02"));
    }),
  );

  it.scoped("counts huddle transcripts without decoding them", () =>
    Effect.gen(function* () {
      const empty = yield* readManifest({ ...PART_ONE, huddleTranscripts: [] });
      const listed = yield* readManifest({
        ...PART_ONE,
        huddleTranscripts: [{ anything: 1 }, "opaque", null],
      });
      const wrapped = yield* readManifest({
        ...PART_ONE,
        huddleTranscripts: { version: 2, transcripts: [{}, {}] },
      });
      const placeholder = yield* readManifest({ ...PART_ONE, huddleTranscripts: [""] });
      const unreadable = yield* readManifest({
        ...PART_ONE,
        extraEntries: [{ name: "huddle_transcripts.json", content: "not json" }],
      });

      expect(empty.huddleTranscriptCount).toBe(0);
      expect(listed.huddleTranscriptCount).toBe(1);
      expect(placeholder.huddleTranscriptCount).toBe(0);
      expect(wrapped.huddleTranscriptCount).toBe(2);
      expect(unreadable.huddleTranscriptCount).toBe(0);
    }),
  );

  it.scoped("reads integration logs from a logs wrapper or a bare array", () =>
    Effect.gen(function* () {
      const logs = [
        {
          app_id: "A1",
          app_type: "Linear",
          change_type: "added",
          date: "1700000000",
          user_name: "ada",
          scope: "chat:write",
        },
        {
          service_id: 42,
          service_type: "Google Drive",
          change_type: "removed",
          date: 1_700_000_100,
        },
        { app_id: "A2", date: "1700000200" },
      ];
      const wrapped = yield* readManifest({ ...PART_ONE, integrationLogs: { logs } });
      const bare = yield* readManifest({ ...PART_ONE, integrationLogs: logs });

      expect(wrapped.integrationLogs).toEqual([
        {
          appId: "A1",
          appType: "Linear",
          serviceId: null,
          serviceType: null,
          changeType: "added",
          date: new Date(1_700_000_000_000),
          userName: "ada",
        },
        {
          appId: null,
          appType: null,
          serviceId: "42",
          serviceType: "Google Drive",
          changeType: "removed",
          date: new Date(1_700_000_100_000),
          userName: null,
        },
      ]);
      expect(bare.integrationLogs).toEqual(wrapped.integrationLogs);
    }),
  );

  it.scoped("fails when the export has no manifests", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        readManifest({ dayFiles: [{ folder: "general", date: "2026-09-01", messages: [] }] }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new ExportManifestMissingError({
            message: "The export has no channels.json or users.json",
          }),
        ),
      );
    }),
  );

  it.scoped("fails with a decode error when a manifest is not an array", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        readManifest({ extraEntries: [{ name: "channels.json", content: '{"id":1}' }] }),
      );

      expect(error._tag).toBe("ExportDecodeError");
    }),
  );
});
