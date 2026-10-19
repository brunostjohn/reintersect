import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Order, Ref } from "effect";
import { runDiscordExtras } from "#chatImport/discord/extras/extras";
import {
  archiveObjectStore,
  CONFIGURED_CDN,
  DISCORD_CDN,
  type FakeImage,
  fakeDiscordImages,
  GIF_BYTES,
  RequestedUrls,
  ScheduledTransforms,
  TransformsTestLayer,
} from "#chatImport/discord/extras/testFixtures";
import { archiveMediaRef } from "#chatImport/discord/files/archiveMedia";
import { isReadyToFinalize } from "#chatImport/finalize";
import { importedEmojiId } from "#chatImport/images/emoji";
import {
  ChatImportScheduling,
  ChatImportSchedulingRecorder,
  ChatImportSchedulingTest,
} from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";

const IMPORT_ID = "discord-import-extras";

const MANIFEST = {
  PartyParrot: `${DISCORD_CDN}/emojis/101.gif`,
  partyparrot: `${DISCORD_CDN}/emojis/102.png`,
  thumbsup: `${DISCORD_CDN}/emojis/103.png`,
  shipit: `${DISCORD_CDN}/emojis/104.png`,
  gone: `${DISCORD_CDN}/emojis/105.png`,
  huge: `${CONFIGURED_CDN}/emojis/106.png`,
  elsewhere: "https://images.example.test/107.png",
  boxed: "archive:missing-part/emojis/108.png",
  x: `${DISCORD_CDN}/emojis/109.png`,
  Cat_Jam: `${CONFIGURED_CDN}/emojis/110.gif`,
};

const IMAGES: Record<string, FakeImage> = {
  [`${DISCORD_CDN}/emojis/101.gif`]: { contentType: "image/gif", bytes: GIF_BYTES },
  [`${DISCORD_CDN}/emojis/102.png`]: {},
  [`${DISCORD_CDN}/emojis/103.png`]: {},
  [`${DISCORD_CDN}/emojis/104.png`]: {},
  [`${CONFIGURED_CDN}/emojis/106.png`]: { contentLength: 3 * 1024 * 1024 },
  "https://images.example.test/107.png": {},
  [`${CONFIGURED_CDN}/emojis/110.gif`]: { contentType: "image/gif", bytes: GIF_BYTES },
};

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  S3TestLayer,
  BunFileSystem.layer,
  TransformsTestLayer,
  fakeDiscordImages(IMAGES),
  ChatImportSchedulingTest,
);

const seed = (includeEmoji: boolean) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: REINTERSECT_ORG_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
        provider: "discord",
        source: "oauth",
        sourceWorkspaceId: "guild-1",
        includeEmoji,
        extrasStatus: "queued",
        private: { create: { emojiManifest: MANIFEST } },
      },
    });
    yield* db.customEmoji.create({
      data: {
        id: "existing-shipit",
        organizationId: REINTERSECT_ORG_ID,
        name: "shipit",
        activeName: "shipit",
        image: "customEmoji/existing-shipit/shipit.png",
      },
    });
  });

describe("runDiscordExtras", () => {
  it.effect("retries finalization scheduling without importing completed extras again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const scheduling = yield* ChatImportScheduling;
      const scheduled = yield* ChatImportSchedulingRecorder;
      const requested = yield* RequestedUrls;

      const failure = new AddJobError({
        jobId: "chat-import-finalize",
        originalError: Option.none(),
      });

      yield* seed(true);
      const first = yield* runDiscordExtras(IMPORT_ID).pipe(
        Effect.provideService(ChatImportScheduling, {
          ...scheduling,
          finalize: () => Effect.fail(failure),
        }),
        Effect.exit,
      );

      expect(first).toEqual(Exit.fail(failure));
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } })).extrasStatus,
      ).toBe("completed");

      const downloads = yield* Ref.get(requested);

      yield* runDiscordExtras(IMPORT_ID);

      expect(yield* Ref.get(requested)).toEqual(downloads);
      expect(yield* Ref.get(scheduled)).toEqual([
        {
          job: "finalize",
          importId: IMPORT_ID,
          reason: "completed",
          restartKey: "extras",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("requests finalization when extras settle after the other tracks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const scheduled = yield* ChatImportSchedulingRecorder;

      yield* seed(false);
      const before = yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          snapshotStatus: "completed",
          proposalStatus: "completed",
          messagesStatus: "completed",
          filesStatus: "completed",
          memoryStatus: "skipped",
        },
      });

      expect(yield* isReadyToFinalize(before)).toBe(false);
      yield* runDiscordExtras(IMPORT_ID);

      const after = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(yield* isReadyToFinalize(after)).toBe(true);
      expect(yield* Ref.get(scheduled)).toContainEqual({
        job: "finalize",
        importId: IMPORT_ID,
        reason: "completed",
        restartKey: "extras",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("imports the server's custom emoji and counts the ones it cannot bring", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;
      const posthog = yield* PosthogTest;
      const requested = yield* RequestedUrls;
      const transforms = yield* ScheduledTransforms;

      yield* seed(true);
      yield* runDiscordExtras(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const emoji = yield* db.customEmoji.findMany({
        where: { organizationId: REINTERSECT_ORG_ID, id: { not: "existing-shipit" } },
        select: { id: true, name: true, activeName: true, teamId: true, image: true },
        orderBy: { name: "asc" },
      });
      const catJamId = importedEmojiId(IMPORT_ID, "Cat_Jam");
      const parrotId = importedEmojiId(IMPORT_ID, "PartyParrot");
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_emoji_imported",
      );

      expect(imported).toMatchObject({
        extrasStatus: "completed",
        customEmojiImported: 2,
        customEmojiSkipped: 8,
      });
      expect(
        Array.map(emoji, ({ id, name, activeName, teamId }) => ({ id, name, activeName, teamId })),
      ).toEqual([
        { id: catJamId, name: "cat_jam", activeName: "cat_jam", teamId: null },
        { id: parrotId, name: "partyparrot", activeName: "partyparrot", teamId: null },
      ]);
      expect(
        Array.every(
          emoji,
          ({ id, image }) => image.startsWith(`customEmoji/${id}/`) && image.endsWith(".gif"),
        ),
      ).toBe(true);
      expect(
        Array.map(yield* s3.getUploadedFiles, ({ bucket, contentType }) => ({
          bucket,
          contentType,
        })),
      ).toEqual([
        { bucket: "apollo", contentType: "image/gif" },
        { bucket: "apollo", contentType: "image/gif" },
      ]);
      expect(Array.sort(yield* Ref.get(requested), Order.string)).toEqual([
        `${CONFIGURED_CDN}/emojis/106.png`,
        `${CONFIGURED_CDN}/emojis/110.gif`,
        `${DISCORD_CDN}/emojis/101.gif`,
        `${DISCORD_CDN}/emojis/105.png`,
      ]);
      expect(yield* Ref.get(transforms)).toEqual(
        expect.arrayContaining([
          { _tag: "emoji", id: catJamId },
          { _tag: "emoji", id: parrotId },
        ]),
      );
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, provider: "discord", imported: 2, skipped: 8 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes the extras without touching emoji the admin turned off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const requested = yield* RequestedUrls;

      yield* seed(false);
      yield* runDiscordExtras(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ extrasStatus: "completed", customEmojiImported: 0 });
      expect(yield* Ref.get(requested)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a cancelled import alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const requested = yield* RequestedUrls;

      yield* seed(true);
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { status: "cancelled" } });
      yield* runDiscordExtras(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ extrasStatus: "queued", customEmojiImported: 0 });
      expect(yield* Ref.get(requested)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads an archive import's emoji from the uploaded export without fetching them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;
      const requested = yield* RequestedUrls;

      const exportRef = (entryPath: string) =>
        archiveMediaRef({ partId: "discord-emoji-part", entryPath });

      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          provider: "discord",
          source: "export",
          includeEmoji: true,
          extrasStatus: "queued",
          private: {
            create: {
              emojiManifest: {
                Blob: exportRef("export/emoji/blob.png"),
                Lost: exportRef("export/emoji/lost.png"),
                Vector: exportRef("export/emoji/vector.svg"),
              },
            },
          },
          exportParts: {
            create: {
              id: "discord-emoji-part",
              objectKey: "parts/discord-emoji.zip",
              fileName: "discord.zip",
              sizeBytes: 1,
            },
          },
        },
      });
      yield* runDiscordExtras(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const blob = yield* db.customEmoji.findUnique({
        where: { id: importedEmojiId(IMPORT_ID, "Blob") },
        select: { name: true },
      });

      expect(imported).toMatchObject({
        extrasStatus: "completed",
        customEmojiImported: 1,
        customEmojiSkipped: 2,
      });
      expect(blob).toEqual({ name: "blob" });
      expect(
        Array.map(yield* s3.getUploadedFiles, ({ bucket, contentType }) => ({
          bucket,
          contentType,
        })),
      ).toEqual([{ bucket: "apollo", contentType: "image/png" }]);
      expect(yield* Ref.get(requested)).toEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          BunFileSystem.layer,
          TransformsTestLayer,
          fakeDiscordImages({}),
          ChatImportSchedulingTest,
          archiveObjectStore({
            objectKey: "parts/discord-emoji.zip",
            entries: [
              { name: "export/emoji/blob.png", content: "blob-bytes" },
              { name: "export/emoji/vector.svg", content: "<svg/>" },
            ],
          }),
        ),
      ),
    ),
  );
});
