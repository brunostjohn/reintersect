import type { ChatImportTrackStatus } from "#chatImport/types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { buildZip } from "@reintersect/chat-import/testing";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, BRUNO_TEAM_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Ref, Stream } from "effect";
import { ChatImportTestLayer } from "#chatImport/chat/testFixtures";
import { discordStubLayer, ok, wireMessage } from "#chatImport/discord/crawl/testDiscord";
import { archiveMediaRef } from "#chatImport/discord/files/archiveMedia";
import { transferDiscordFiles } from "#chatImport/discord/files/transfer";
import { FileTrickleStep } from "#chatImport/fileQueue";
import { SearchSyncScheduler } from "#services/searchSync";

const IMPORT_ID = "discord-files";
const CHANNEL = "1200000000000000001";
const MESSAGE = "1300000000000000001";
const ATTACHMENT = "1500000000000000001";
const ARCHIVE_ID = "discord-archive-message";
const EXPIRED_URL = `https://cdn.discordapp.com/attachments/${CHANNEL}/${ATTACHMENT}/a.png?ex=1`;
const FRESH_URL = `https://cdn.discordapp.com/attachments/${CHANNEL}/${ATTACHMENT}/a.png?ex=2`;
const PART_ID = "part-discord";
const PART_KEY = "parts/discord.zip";

class HttpCalls extends Context.Tag("test/DiscordHttpCalls")<
  HttpCalls,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const httpLayer = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    const calls = yield* HttpCalls;

    return HttpClient.make((request) =>
      Ref.update(calls, Array.append(request.url)).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            request.url === FRESH_URL
              ? new Response(new Uint8Array([1, 2, 3, 4]), {
                  status: 200,
                  headers: { "content-length": "4" },
                })
              : new Response(null, { status: 403 }),
          ),
        ),
      ),
    );
  }),
).pipe(Layer.provideMerge(Layer.effect(HttpCalls, Ref.make<ReadonlyArray<string>>([]))));

const objectStore = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    const zip = yield* buildZip({
      entries: [{ name: "export/general.json_Files/photo.png", content: "photo-bytes" }],
    });

    return S3Service.make({
      ...s3,
      streamObject: ({ key }) => Stream.make(key === PART_KEY ? zip : new Uint8Array()),
    });
  }),
).pipe(Layer.provideMerge(S3TestLayer));

const searchSyncLayer = Layer.succeed(SearchSyncScheduler, {
  scheduleAgentConversationMessagesSync: () => Effect.void,
  schedulePostSync: () => Effect.void,
  schedulePostDecisionSync: () => Effect.void,
  scheduleMemorySync: () => Effect.void,
  scheduleMemoriesSync: () => Effect.void,
  scheduleAssetSync: () => Effect.void,
  scheduleCallTranscriptSync: () => Effect.void,
  scheduleLinkSync: () => Effect.void,
});

const discordLayer = discordStubLayer(({ path }) =>
  path === `/channels/${CHANNEL}/messages/${MESSAGE}`
    ? ok(
        wireMessage({
          id: MESSAGE,
          channelId: CHANNEL,
          author: { id: "1100000000000000001", username: "ada" },
          attachments: [{ id: ATTACHMENT, url: FRESH_URL }],
        }),
      )
    : { status: 404, body: { message: "Unknown Message", code: 10_008 } },
);

const testLayer = Layer.mergeAll(
  ChatImportTestLayer,
  discordLayer,
  httpLayer,
  objectStore,
  searchSyncLayer,
  BunFileSystem.layer,
);

interface SeedFile {
  readonly sourceFileId: string;
  readonly downloadUrl: string;
}

const seed = Effect.fn("test.seedDiscordFiles")(function* (
  messagesStatus: ChatImportTrackStatus,
  files: ReadonlyArray<SeedFile>,
) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "oauth",
      sourceWorkspaceId: "1000000000000000001",
      messagesStatus,
      filesStatus: "running",
      filesTotal: files.length,
      exportParts: {
        create: { id: PART_ID, objectKey: PART_KEY, fileName: "discord.zip", sizeBytes: 1 },
      },
    },
  });
  yield* db.chatImportChannel.create({
    data: { importId: IMPORT_ID, sourceChannelId: CHANNEL, name: "general" },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: ARCHIVE_ID,
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      provider: "discord",
      teamId: BRUNO_TEAM_ID,
      sourceChannelId: CHANNEL,
      sourceChannelName: "general",
      sourceMessageId: MESSAGE,
      kind: "message",
      plainText: "photo",
      createdAt: new Date("2026-09-01T10:00:00Z"),
    },
  });
  yield* db.chatImportFile.createMany({
    data: Array.map(files, ({ sourceFileId, downloadUrl }) => ({
      importId: IMPORT_ID,
      sourceFileId,
      name: `${sourceFileId}.png`,
      mimetype: "image/png",
      sizeBytes: 4,
      downloadUrl,
      firstMessageId: ARCHIVE_ID,
      messageAt: new Date("2026-09-01T10:00:00Z"),
    })),
  });

  return yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
});

const fileStatuses = Effect.flatMap(PrismaService, (db) =>
  db.chatImportFile.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { sourceFileId: "asc" },
    select: { sourceFileId: true, status: true, skipReason: true },
  }),
);

describe("transferDiscordFiles", () => {
  it.effect("refreshes an expired attachment URL from its message and retries once", () =>
    Effect.gen(function* () {
      const calls = yield* HttpCalls;
      const s3 = yield* S3Test;

      const imported = yield* seed("completed", [
        { sourceFileId: ATTACHMENT, downloadUrl: EXPIRED_URL },
      ]);
      const step = yield* transferDiscordFiles(imported);

      expect(step).toEqual(FileTrickleStep.Advance({ delayMs: 0 }));
      expect(yield* Ref.get(calls)).toEqual([EXPIRED_URL, FRESH_URL]);
      expect(yield* fileStatuses).toEqual([
        { sourceFileId: ATTACHMENT, status: "uploaded", skipReason: null },
      ]);
      expect(yield* s3.getUploadedFiles).toEqual([
        expect.objectContaining({ bucket: "aphrodite", contentLength: 4 }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("uploads archive media from the stored export part in one batch", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      const imported = yield* seed("completed", [
        {
          sourceFileId: "A1",
          downloadUrl: archiveMediaRef({
            partId: PART_ID,
            entryPath: "export/general.json_Files/photo.png",
          }),
        },
        {
          sourceFileId: "A2",
          downloadUrl: archiveMediaRef({ partId: PART_ID, entryPath: "export/missing.png" }),
        },
      ]);

      yield* transferDiscordFiles(imported);

      expect(yield* fileStatuses).toEqual([
        { sourceFileId: "A1", status: "uploaded", skipReason: null },
        { sourceFileId: "A2", status: "skipped", skipReason: "notFound" },
      ]);
      expect(yield* s3.getUploadedFiles).toEqual([
        expect.objectContaining({ contentLength: "photo-bytes".length }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps polling while the crawl runs and completes once it settled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const crawling = yield* seed("running", []);

      expect(yield* transferDiscordFiles(crawling)).toEqual(
        FileTrickleStep.Advance({ delayMs: 20_000 }),
      );

      const settled = yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { messagesStatus: "completed" },
      });

      expect(yield* transferDiscordFiles(settled)).toEqual(FileTrickleStep.Complete());
    }).pipe(Effect.provide(testLayer)),
  );
});
