import type { SnapshotChannelRow } from "#slackImport/channels";
import { describe, expect, it, vi } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { upsertSnapshotChannels } from "#slackImport/channels";

const IMPORT_ID = "slack-import-channels";

const SLACK_CREATED_AT = new Date("2024-01-02T03:04:05.678Z");

const testLayer = createAllDbsLayer({ seed: true });

const channel = (
  fields: Partial<SnapshotChannelRow> & Pick<SnapshotChannelRow, "slackChannelId">,
): SnapshotChannelRow => ({
  name: fields.slackChannelId.toLowerCase(),
  topic: "",
  purpose: "",
  memberCount: null,
  memberSlackIds: [],
  membersUnknown: false,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  createdAt: null,
  ...fields,
});

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: { id: IMPORT_ID, organizationId: REINTERSECT_ORG_ID, source: "export" },
  });
});

const loadChannels = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.slackImportChannel.findMany({ where: { importId: IMPORT_ID } });

  return new Map(Array.map(rows, (row) => [row.slackChannelId, row] as const));
});

describe("upsertSnapshotChannels", () => {
  it.effect("writes 2,000 channels in one statement", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;

      const executeRaw = vi.spyOn(db, "$executeRaw");
      const upsert = vi.spyOn(db.slackImportChannel, "upsert");
      const channels = Array.makeBy(2000, (index) =>
        channel({ slackChannelId: `C${index.toString().padStart(5, "0")}` }),
      );
      const written = yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({
            slackChannelId: "C00000",
            name: "général",
            topic: 'Ship "v2", {braces} \\ and, commas',
            purpose: "Company-wide announcements",
            memberCount: 3,
            memberSlackIds: ["U3", "U1", "U2"],
            isGeneral: true,
            createdAt: SLACK_CREATED_AT,
          }),
          ...channels,
        ],
      });
      const stored = yield* loadChannels;

      expect(written).toBe(2000);
      expect(executeRaw).toHaveBeenCalledOnce();
      expect(upsert).not.toHaveBeenCalled();
      expect(stored.size).toBe(2000);
      expect(new Set(Array.map([...stored.values()], ({ id }) => id)).size).toBe(2000);
      expect(stored.get("C00000")).toMatchObject({
        name: "général",
        topic: 'Ship "v2", {braces} \\ and, commas',
        purpose: "Company-wide announcements",
        memberCount: 3,
        memberSlackIds: ["U3", "U1", "U2"],
        isArchived: false,
        isPrivate: false,
        isGeneral: true,
        slackCreatedAt: SLACK_CREATED_AT,
        decision: "keep",
      });
      expect(stored.get("C01999")).toMatchObject({
        name: "c01999",
        topic: "",
        memberCount: null,
        memberSlackIds: [],
        slackCreatedAt: null,
      });
      expect(stored.get("C01999")?.createdAt).toBeInstanceOf(Date);
      expect(stored.get("C01999")?.updatedAt).toBeInstanceOf(Date);

      executeRaw.mockRestore();
      upsert.mockRestore();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps stored details the snapshot lacks and always refreshes the flags", () =>
    Effect.gen(function* () {
      yield* seedImport;
      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({
            slackChannelId: "CKEEP",
            name: "general",
            topic: "Old topic",
            purpose: "Old purpose",
            memberCount: 4,
            memberSlackIds: ["U1", "U2"],
            isGeneral: true,
            createdAt: SLACK_CREATED_AT,
          }),
          channel({
            slackChannelId: "CREPLACE",
            topic: "Old topic",
            purpose: "Old purpose",
            memberCount: 2,
            memberSlackIds: ["U1"],
            createdAt: SLACK_CREATED_AT,
          }),
        ],
      });

      const first = yield* loadChannels;
      const replacedAt = new Date("2025-06-07T08:09:10.111Z");

      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({
            slackChannelId: "CKEEP",
            name: "general-renamed",
            isArchived: true,
            isPrivate: true,
          }),
          channel({
            slackChannelId: "CREPLACE",
            name: "replaced",
            topic: "New topic",
            purpose: "New purpose",
            memberCount: 5,
            memberSlackIds: ["U9", "U8"],
            createdAt: replacedAt,
          }),
        ],
      });

      const second = yield* loadChannels;

      expect(second.get("CKEEP")).toMatchObject({
        id: first.get("CKEEP")?.id,
        name: "general-renamed",
        topic: "Old topic",
        purpose: "Old purpose",
        memberCount: 4,
        memberSlackIds: ["U1", "U2"],
        isArchived: true,
        isPrivate: true,
        isGeneral: false,
        slackCreatedAt: SLACK_CREATED_AT,
      });
      expect(second.get("CREPLACE")).toMatchObject({
        id: first.get("CREPLACE")?.id,
        name: "replaced",
        topic: "New topic",
        purpose: "New purpose",
        memberCount: 5,
        memberSlackIds: ["U9", "U8"],
        slackCreatedAt: replacedAt,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks unknown membership only while no members are stored", () =>
    Effect.gen(function* () {
      yield* seedImport;
      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({ slackChannelId: "CUNKNOWN", memberCount: 12, membersUnknown: true }),
          channel({ slackChannelId: "CKNOWN", memberSlackIds: ["U1", "U2"] }),
        ],
      });

      const first = yield* loadChannels;

      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({ slackChannelId: "CUNKNOWN", memberSlackIds: ["U3"] }),
          channel({ slackChannelId: "CKNOWN", membersUnknown: true }),
        ],
      });

      const second = yield* loadChannels;

      expect(first.get("CUNKNOWN")).toMatchObject({ membersUnknown: true, memberSlackIds: [] });
      expect(first.get("CKNOWN")).toMatchObject({ membersUnknown: false });
      expect(second.get("CUNKNOWN")).toMatchObject({
        membersUnknown: false,
        memberSlackIds: ["U3"],
      });
      expect(second.get("CKNOWN")).toMatchObject({
        membersUnknown: false,
        memberSlackIds: ["U1", "U2"],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes nothing for an empty snapshot", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;

      const executeRaw = vi.spyOn(db, "$executeRaw");
      const written = yield* upsertSnapshotChannels({ importId: IMPORT_ID, channels: [] });

      expect(written).toBe(0);
      expect(executeRaw).not.toHaveBeenCalled();

      executeRaw.mockRestore();
    }).pipe(Effect.provide(testLayer)),
  );
});
