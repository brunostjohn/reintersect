import type { SnapshotChannelRow } from "#chatImport/channels";
import { describe, expect, it, vi } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { mergeChannelSharing, upsertSnapshotChannels } from "#chatImport/channels";

const IMPORT_ID = "chat-import-channels";

const SOURCE_CREATED_AT = new Date("2024-01-02T03:04:05.678Z");

const testLayer = createAllDbsLayer({ seed: true });

const channel = (
  fields: Partial<SnapshotChannelRow> & Pick<SnapshotChannelRow, "sourceChannelId">,
): SnapshotChannelRow => ({
  name: fields.sourceChannelId.toLowerCase(),
  topic: "",
  purpose: "",
  memberCount: null,
  memberSourceIds: [],
  membersUnknown: false,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  createdAt: null,
  kind: "text",
  categoryName: null,
  sourceParentId: null,
  ...fields,
});

const sharedWith = (sourceChannelId: string, sharedWithTeamIds: ReadonlyArray<string>) => ({
  ...channel({ sourceChannelId }),
  sharedWithTeamIds,
});

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
    },
  });
});

const loadChannels = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.chatImportChannel.findMany({ where: { importId: IMPORT_ID } });

  return new Map(Array.map(rows, (row) => [row.sourceChannelId, row] as const));
});

describe("upsertSnapshotChannels", () => {
  it.effect("writes 2,000 channels in one statement", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;

      const executeRaw = vi.spyOn(db, "$executeRaw");
      const upsert = vi.spyOn(db.chatImportChannel, "upsert");
      const channels = Array.makeBy(2000, (index) =>
        channel({ sourceChannelId: `C${index.toString().padStart(5, "0")}` }),
      );
      const written = yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({
            sourceChannelId: "C00000",
            name: "général",
            topic: 'Ship "v2", {braces} \\ and, commas',
            purpose: "Company-wide announcements",
            memberCount: 3,
            memberSourceIds: ["U3", "U1", "U2"],
            isGeneral: true,
            createdAt: SOURCE_CREATED_AT,
            kind: "announcement",
            categoryName: "Company",
            sourceParentId: "CAT1",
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
        memberSourceIds: ["U3", "U1", "U2"],
        isArchived: false,
        isPrivate: false,
        isGeneral: true,
        sourceCreatedAt: SOURCE_CREATED_AT,
        kind: "announcement",
        categoryName: "Company",
        sourceParentId: "CAT1",
        decision: "keep",
      });
      expect(stored.get("C01999")).toMatchObject({
        name: "c01999",
        topic: "",
        memberCount: null,
        memberSourceIds: [],
        sourceCreatedAt: null,
        kind: "text",
        categoryName: null,
        sourceParentId: null,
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
            sourceChannelId: "CKEEP",
            name: "general",
            topic: "Old topic",
            purpose: "Old purpose",
            memberCount: 4,
            memberSourceIds: ["U1", "U2"],
            isGeneral: true,
            createdAt: SOURCE_CREATED_AT,
          }),
          channel({
            sourceChannelId: "CREPLACE",
            topic: "Old topic",
            purpose: "Old purpose",
            memberCount: 2,
            memberSourceIds: ["U1"],
            createdAt: SOURCE_CREATED_AT,
          }),
        ],
      });

      const first = yield* loadChannels;
      const replacedAt = new Date("2025-06-07T08:09:10.111Z");

      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({
            sourceChannelId: "CKEEP",
            name: "general-renamed",
            isArchived: true,
            isPrivate: true,
          }),
          channel({
            sourceChannelId: "CREPLACE",
            name: "replaced",
            topic: "New topic",
            purpose: "New purpose",
            memberCount: 5,
            memberSourceIds: ["U9", "U8"],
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
        memberSourceIds: ["U1", "U2"],
        isArchived: true,
        isPrivate: true,
        isGeneral: false,
        sourceCreatedAt: SOURCE_CREATED_AT,
      });
      expect(second.get("CREPLACE")).toMatchObject({
        id: first.get("CREPLACE")?.id,
        name: "replaced",
        topic: "New topic",
        purpose: "New purpose",
        memberCount: 5,
        memberSourceIds: ["U9", "U8"],
        sourceCreatedAt: replacedAt,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks unknown membership only while no members are stored", () =>
    Effect.gen(function* () {
      yield* seedImport;
      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({ sourceChannelId: "CUNKNOWN", memberCount: 12, membersUnknown: true }),
          channel({ sourceChannelId: "CKNOWN", memberSourceIds: ["U1", "U2"] }),
        ],
      });

      const first = yield* loadChannels;

      yield* upsertSnapshotChannels({
        importId: IMPORT_ID,
        channels: [
          channel({ sourceChannelId: "CUNKNOWN", memberSourceIds: ["U3"] }),
          channel({ sourceChannelId: "CKNOWN", membersUnknown: true }),
        ],
      });

      const second = yield* loadChannels;

      expect(first.get("CUNKNOWN")).toMatchObject({ membersUnknown: true, memberSourceIds: [] });
      expect(first.get("CKNOWN")).toMatchObject({ membersUnknown: false });
      expect(second.get("CUNKNOWN")).toMatchObject({
        membersUnknown: false,
        memberSourceIds: ["U3"],
      });
      expect(second.get("CKNOWN")).toMatchObject({
        membersUnknown: false,
        memberSourceIds: ["U1", "U2"],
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

describe("mergeChannelSharing", () => {
  const sharing = Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.chatImportChannel.findMany({
      where: { importId: IMPORT_ID },
      orderBy: { sourceChannelId: "asc" },
      select: { sourceChannelId: true, sharedWithTeamIds: true, reconnectAfterImport: true },
    });
  });

  it.effect(
    "turns Connect on the first time a channel is seen shared and keeps a later choice",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedImport;
        yield* upsertSnapshotChannels({
          importId: IMPORT_ID,
          channels: [
            channel({ sourceChannelId: "CSHARED" }),
            channel({ sourceChannelId: "CINTERNAL" }),
          ],
        });
        yield* mergeChannelSharing({
          importId: IMPORT_ID,
          channels: [sharedWith("CSHARED", ["TPARTNER"]), sharedWith("CINTERNAL", [])],
        });

        const first = yield* sharing;

        yield* db.chatImportChannel.updateMany({
          where: { importId: IMPORT_ID, sourceChannelId: "CSHARED" },
          data: { reconnectAfterImport: false },
        });
        yield* mergeChannelSharing({
          importId: IMPORT_ID,
          channels: [sharedWith("CSHARED", ["TAGENCY", "TPARTNER"])],
        });

        expect(first).toEqual([
          { sourceChannelId: "CINTERNAL", sharedWithTeamIds: [], reconnectAfterImport: false },
          {
            sourceChannelId: "CSHARED",
            sharedWithTeamIds: ["TPARTNER"],
            reconnectAfterImport: true,
          },
        ]);
        expect(yield* sharing).toEqual([
          { sourceChannelId: "CINTERNAL", sharedWithTeamIds: [], reconnectAfterImport: false },
          {
            sourceChannelId: "CSHARED",
            sharedWithTeamIds: ["TAGENCY", "TPARTNER"],
            reconnectAfterImport: false,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "records sharing found after the circles were confirmed without turning Connect on",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedImport;
        yield* db.chatImport.update({
          where: { id: IMPORT_ID },
          data: { circlesConfirmedAt: new Date("2026-09-20T00:00:00.000Z") },
        });
        yield* upsertSnapshotChannels({
          importId: IMPORT_ID,
          channels: [channel({ sourceChannelId: "CSHARED" })],
        });
        yield* mergeChannelSharing({
          importId: IMPORT_ID,
          channels: [sharedWith("CSHARED", ["TPARTNER"])],
        });

        expect(yield* sharing).toEqual([
          {
            sourceChannelId: "CSHARED",
            sharedWithTeamIds: ["TPARTNER"],
            reconnectAfterImport: false,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );
});
