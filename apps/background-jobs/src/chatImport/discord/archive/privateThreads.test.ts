import type { ImportWindow } from "@reintersect/chat-import";
import type { DceArchiveChannel, DceArchiveThread } from "@reintersect/discord-export";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import {
  archiveSources,
  privateThreadSnapshots,
  withoutPrivateThreads,
} from "#chatImport/discord/archive/privateThreads";

const PARENT_ID = "1000000000000000101";

const WINDOW: ImportWindow = {
  startMs: Date.parse("2026-07-01T00:00:00.000Z"),
  endMs: Date.parse("2026-10-01T00:00:00.000Z"),
  windowDays: 90,
};

const thread = (fields: Partial<DceArchiveThread> & Pick<DceArchiveThread, "id" | "name">) =>
  ({
    parentId: PARENT_ID,
    isPrivate: false,
    entryNames: [`${fields.name}.json`],
    messageCount: 2,
    newestMessageMs: Date.parse("2026-09-12T00:00:00.000Z"),
    humanAuthorIds: ["ada"],
    ...fields,
  }) satisfies DceArchiveThread;

const release = thread({ id: "1000000000000000210", name: "Release plan" });

const hiring = thread({
  id: "1000000000000000220",
  name: "Hiring",
  isPrivate: true,
  humanAuthorIds: ["grace"],
});

const general: DceArchiveChannel = {
  snapshot: {
    sourceChannelId: PARENT_ID,
    name: "general",
    topic: "",
    purpose: "",
    memberCount: null,
    memberSourceIds: [],
    isArchived: false,
    isPrivate: false,
    isGeneral: true,
    createdAt: null,
    kind: "text",
    categoryName: null,
    sourceParentId: null,
  },
  entryNames: ["general.json"],
  threads: [release, hiring],
  messageCount: 5,
  newestMessageMs: Date.parse("2026-09-13T00:00:00.000Z"),
};

describe("archive private threads", () => {
  it("drops private threads from their parent's import", () => {
    expect(withoutPrivateThreads(general).threads).toEqual([release]);
  });

  it("gives an opted-in private thread a source of its own, keyed by the thread id", () => {
    const sources = archiveSources([general]);

    expect(
      Option.map(HashMap.get(sources, PARENT_ID), ({ threads }) =>
        Array.map(threads, ({ id }) => id),
      ),
    ).toEqual(Option.some([release.id]));
    expect(HashMap.get(sources, hiring.id)).toEqual(
      Option.some(expect.objectContaining({ entryNames: [], threads: [hiring], messageCount: 2 })),
    );
  });

  it("lists each private thread as a private row its participants belong to", () => {
    expect(privateThreadSnapshots([general], WINDOW)).toEqual([
      {
        row: expect.objectContaining({
          sourceChannelId: hiring.id,
          name: "Hiring",
          kind: "privateThread",
          isPrivate: true,
          sourceParentId: PARENT_ID,
          memberSourceIds: ["grace"],
          memberCount: 1,
          membersUnknown: false,
        }),
        evidence: expect.objectContaining({
          sourceChannelId: hiring.id,
          recentMessageCount: 2,
          newestMessageAt: Option.some(new Date("2026-09-12T00:00:00.000Z")),
        }),
      },
    ]);
  });
});
