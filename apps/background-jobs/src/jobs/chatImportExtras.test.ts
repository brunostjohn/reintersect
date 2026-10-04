import type { SlackBookmark, SlackImage } from "@reintersect/effect/services";
import type { TransformTarget } from "#exports/transformImage";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackHttpStatusCause,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
} from "effect";
import {
  DISCORD_CDN,
  fakeDiscordImages,
  GIF_BYTES,
  RequestedUrls,
} from "#chatImport/discord/extras/testFixtures";
import { importedEmojiId } from "#chatImport/images/emoji";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportExtras } from "#jobs/chatImportExtras";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

const IMPORT_ID = "slack-import-extras";

type SlackService = Parameters<typeof Slack.make>[0];

const notInChannel = (operation: "bookmarksList" | "pinsList") =>
  new SlackApiError({ operation, cause: new SlackPlatformCause({ code: "not_in_channel" }) });

const bookmark = (fields: Partial<SlackBookmark> & Pick<SlackBookmark, "id">): SlackBookmark => ({
  title: "",
  link: Option.none(),
  emoji: Option.none(),
  iconUrl: Option.none(),
  type: "link",
  ...fields,
});

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const EMOJI_URL = "https://emoji.slack-edge.com/T1";

const gif: SlackImage = { contentType: "image/gif", bytes: new Uint8Array([71, 73, 70]) };

const emojiFailure = (code: string) =>
  new SlackApiError({ operation: "imageDownload", cause: new SlackPlatformCause({ code }) });

class ScheduledTransforms extends Context.Tag("test/ScheduledTransforms")<
  ScheduledTransforms,
  Ref.Ref<ReadonlyArray<{ readonly target: TransformTarget; readonly imageKey?: string }>>
>() {}

const transformsLayer = Layer.effect(
  ImageTransformScheduler,
  Effect.gen(function* () {
    const scheduled = yield* ScheduledTransforms;

    return {
      scheduleTransform: (target: TransformTarget, imageKey?: string) =>
        Ref.update(scheduled, Array.append({ target, imageKey })),
    };
  }),
).pipe(
  Layer.provideMerge(
    Layer.effect(
      ScheduledTransforms,
      Ref.make<ReadonlyArray<{ readonly target: TransformTarget; readonly imageKey?: string }>>([]),
    ),
  ),
);

const slackLayer = (overrides: Partial<SlackService>) =>
  Layer.succeed(
    Slack,
    Slack.make({
      ...makeSlackStub(),
      authorizeUrl: () => "",
      exchangeCode: unexpected,
      revokeToken: unexpected,
      teamInfo: unexpected,
      listConversations: () => Stream.dieMessage("Unexpected Slack call"),
      listConversationMembers: unexpected,
      listUsers: () => Stream.dieMessage("Unexpected Slack call"),
      listEmoji: unexpected,
      listBookmarks: unexpected,
      listPins: unexpected,
      postMessage: unexpected,
      searchMessages: unexpected,
      downloadPrivateFile: unexpected,
      downloadImage: unexpected,
      ...overrides,
    }),
  );

const workspaceSlack = slackLayer({
  listBookmarks: ({ channelId }) =>
    channelId === "C1"
      ? Effect.succeed([
          bookmark({
            id: "Bk1",
            title: "Runbook",
            link: Option.some("https://example.test/runbook"),
            emoji: Option.some(":rocket:"),
            iconUrl: Option.some("https://example.test/favicon.ico"),
          }),
          bookmark({ id: "Bk2", title: "Folder" }),
        ])
      : Effect.fail(notInChannel("bookmarksList")),
  listPins: ({ channelId }) =>
    channelId === "C1" ? Effect.succeed(["1.1", "2.2"]) : Effect.fail(notInChannel("pinsList")),
  listEmoji: () =>
    Effect.succeed({
      partyparrot: `${EMOJI_URL}/partyparrot.gif`,
      fastparrot: "alias:partyparrot",
    }),
  downloadImage: () => Effect.succeed(gif),
});

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const DISCORD_EMOJI_URL = `${DISCORD_CDN}/emojis/101.gif`;

const testLayer = (slack: Layer.Layer<Slack>) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    EncryptionLayer,
    S3TestLayer,
    BunFileSystem.layer,
    transformsLayer,
    ChatImportSchedulingTest,
    fakeDiscordImages({ [DISCORD_EMOJI_URL]: { contentType: "image/gif", bytes: GIF_BYTES } }),
    slack,
  );

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const tokenEnvelope = yield* encryption.encryptChatImportToken({
    importId: IMPORT_ID,
    token: Redacted.make("xoxp-extras"),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      extrasStatus: "queued",
      private: { create: { tokenEnvelope } },
      groups: {
        create: [
          { id: "extras-group", name: "Ops", emoji: "🛠️", position: 0, teamId: BRUNO_TEAM_ID },
        ],
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      { importId: IMPORT_ID, sourceChannelId: "C1", name: "ops", groupId: "extras-group" },
      { importId: IMPORT_ID, sourceChannelId: "C2", name: "ops-private", groupId: "extras-group" },
      { importId: IMPORT_ID, sourceChannelId: "C3", name: "random", decision: "skip" },
    ],
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: "sam_extras_pinned",
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      provider: "slack",
      teamId: BRUNO_TEAM_ID,
      sourceChannelId: "C1",
      sourceChannelName: "ops",
      sourceMessageId: "1.1",
      kind: "message",
      plainText: "Pinned runbook",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    },
  });
});

const run = ChatImportExtras.run({ importId: IMPORT_ID }, Option.none());

describe("ChatImportExtras", () => {
  it.effect("imports bookmarks, pins and custom emoji once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;
      const transforms = yield* ScheduledTransforms;
      const posthog = yield* PosthogTest;

      yield* seed;
      yield* run;
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { extrasStatus: "queued" },
      });
      yield* run;

      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { private: true },
      });
      const bookmarks = yield* db.teamBookmark.findMany({
        where: { teamId: BRUNO_TEAM_ID, chatImportBookmark: { isNot: null } },
        include: { chatImportBookmark: true },
      });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
      });
      const pinned = yield* db.chatArchiveMessage.findUniqueOrThrow({
        where: { id: "sam_extras_pinned" },
      });

      expect(bookmarks).toHaveLength(1);
      expect(bookmarks[0]).toMatchObject({
        kind: "link",
        parentId: null,
        name: "Runbook",
        href: "https://example.test/runbook",
        emoji: "🚀",
        chatImportBookmark: { sourceBookmarkId: "Bk1", sourceChannelId: "C1" },
      });
      expect(bookmarks[0]?.position.length).toBeGreaterThan(0);
      expect(channels.map(({ pinnedMessageIds }) => pinnedMessageIds)).toEqual([
        ["1.1", "2.2"],
        [],
        [],
      ]);
      expect(pinned.pinned).toBe(true);
      expect(imported).toMatchObject({
        extrasStatus: "completed",
        bookmarksImported: 1,
        customEmojiCount: 2,
        customEmojiImported: 2,
        customEmojiSkipped: 0,
        private: {
          emojiManifest: {
            partyparrot: `${EMOJI_URL}/partyparrot.gif`,
            fastparrot: "alias:partyparrot",
          },
        },
      });

      const emoji = yield* db.customEmoji.findMany({
        where: {
          organizationId: REINTERSECT_ORG_ID,
          name: { in: ["fastparrot", "partyparrot"] },
        },
        orderBy: { name: "asc" },
      });
      const [fastId, partyId] = Array.map(emoji, ({ id }) => id);
      const uploads = yield* s3.getUploadedFiles;
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_emoji_imported",
      );

      expect(fastId).toMatch(/^e[0-9a-f]{24}$/);
      expect(
        Array.map(emoji, ({ id, name, activeName, teamId, addedByMemberId, image }) => ({
          id,
          name,
          activeName,
          teamId,
          addedByMemberId,
          image: image.startsWith(`customEmoji/${id}/`) && image.endsWith(".gif"),
        })),
      ).toEqual([
        {
          id: fastId,
          name: "fastparrot",
          activeName: "fastparrot",
          teamId: null,
          addedByMemberId: BRUNO_MEMBER_ID,
          image: true,
        },
        {
          id: partyId,
          name: "partyparrot",
          activeName: "partyparrot",
          teamId: null,
          addedByMemberId: BRUNO_MEMBER_ID,
          image: true,
        },
      ]);
      expect(Array.map(uploads, ({ bucket, contentType }) => ({ bucket, contentType }))).toEqual([
        { bucket: "apollo", contentType: "image/gif" },
        { bucket: "apollo", contentType: "image/gif" },
      ]);
      expect(Array.map(yield* Ref.get(transforms), ({ target }) => target)).toHaveLength(4);
      expect(Array.map(yield* Ref.get(transforms), ({ target }) => target)).toEqual(
        expect.arrayContaining([
          { _tag: "emoji", id: fastId },
          { _tag: "emoji", id: partyId },
        ]),
      );
      expect(events.map(({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, imported: 2, skipped: 0 },
        { import_id: IMPORT_ID, imported: 2, skipped: 0 },
      ]);
    }).pipe(Effect.provide(testLayer(workspaceSlack))),
  );

  it.effect("skips the extras the admin turned off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { includeBookmarks: false, includePins: false },
      });
      yield* run;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        extrasStatus: "completed",
        bookmarksImported: 0,
        customEmojiCount: 1,
        customEmojiImported: 1,
      });
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            listEmoji: () => Effect.succeed({ partyparrot: `${EMOJI_URL}/p.gif` }),
            downloadImage: () => Effect.succeed(gif),
          }),
        ),
      ),
    ),
  );

  it.effect("counts the emoji it cannot bring without failing the extras track", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const transforms = yield* ScheduledTransforms;

      yield* seed;
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { includeBookmarks: false, includePins: false },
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
      yield* run;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const emoji = yield* db.customEmoji.findMany({
        where: { organizationId: REINTERSECT_ORG_ID },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });

      expect(imported).toMatchObject({
        extrasStatus: "completed",
        customEmojiCount: 5,
        customEmojiImported: 1,
        customEmojiSkipped: 6,
      });
      expect(Array.map(emoji, ({ name }) => name)).toEqual(["partyparrot", "shipit"]);
      expect(Array.map(yield* Ref.get(transforms), ({ target }) => target)).toEqual([
        { _tag: "emoji", id: emoji[0]?.id },
      ]);
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            listEmoji: () =>
              Effect.succeed({
                partyparrot: `${EMOJI_URL}/partyparrot.gif`,
                thumbsup: `${EMOJI_URL}/thumbsup.png`,
                shipit: `${EMOJI_URL}/shipit.png`,
                gone: `${EMOJI_URL}/gone.png`,
                huge: `${EMOJI_URL}/huge.png`,
                yes: "alias:white_check_mark",
                whirl: "alias:whirl",
              }),
            downloadImage: ({ url }) =>
              Effect.suspend(() => {
                if (url.endsWith("/gone.png")) return Effect.fail(emojiFailure("file_not_found"));
                if (url.endsWith("/huge.png")) return Effect.fail(emojiFailure("too_large"));

                return Effect.succeed(gif);
              }),
          }),
        ),
      ),
    ),
  );

  it.effect("counts an emoji whose image stays unavailable instead of failing the track", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { includeBookmarks: false, includePins: false },
      });

      const exit = yield* Effect.exit(run);
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(imported).toMatchObject({
        status: "active",
        extrasStatus: "completed",
        customEmojiImported: 0,
        customEmojiSkipped: 1,
      });
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            listEmoji: () => Effect.succeed({ partyparrot: `${EMOJI_URL}/partyparrot.gif` }),
            downloadImage: () =>
              Effect.fail(
                new SlackApiError({
                  operation: "imageDownload",
                  cause: new SlackHttpStatusCause({ status: 503 }),
                }),
              ),
          }),
        ),
      ),
    ),
  );

  it.effect("fails only the extras track when Slack revoked the token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* run;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        status: "active",
        failedStage: null,
        failureCode: null,
        extrasStatus: "failed",
      });
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            listBookmarks: () =>
              Effect.fail(
                new SlackTokenInvalidError({ operation: "bookmarksList", code: "invalid_auth" }),
              ),
            listPins: () =>
              Effect.fail(
                new SlackTokenInvalidError({ operation: "pinsList", code: "invalid_auth" }),
              ),
          }),
        ),
      ),
    ),
  );

  it.effect("marks only the extras track failed when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* ChatImportExtras.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(notInChannel("pinsList")),
      ) ?? Effect.void;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ status: "active", extrasStatus: "failed" });
    }).pipe(Effect.provide(testLayer(slackLayer({})))),
  );

  it.effect("runs the Discord extras for a Discord import without touching Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const requested = yield* RequestedUrls;

      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          provider: "discord",
          source: "oauth",
          sourceWorkspaceId: "guild-1",
          extrasStatus: "queued",
          private: { create: { emojiManifest: { PartyParrot: DISCORD_EMOJI_URL } } },
        },
      });
      yield* run;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const emoji = yield* db.customEmoji.findUnique({
        where: { id: importedEmojiId(IMPORT_ID, "PartyParrot") },
        select: { name: true },
      });

      expect(imported).toMatchObject({
        extrasStatus: "completed",
        customEmojiImported: 1,
        customEmojiSkipped: 0,
      });
      expect(emoji).toEqual({ name: "partyparrot" });
      expect(yield* Ref.get(requested)).toEqual([DISCORD_EMOJI_URL]);
    }).pipe(Effect.provide(testLayer(slackLayer({})))),
  );

  it.effect("keeps the extras track running and waits when Slack rate limits a channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;

      const exit = yield* Effect.exit(run);
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(imported).toMatchObject({
        status: "active",
        failureCode: null,
        extrasStatus: "running",
        extrasCursor: null,
      });
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "extras",
          importId: IMPORT_ID,
          delayMs: 120_000,
          continuation: expect.any(Number),
        },
      ]);
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            listBookmarks: () => Effect.succeed([]),
            listPins: () =>
              Effect.fail(
                new SlackRateLimitedError({ operation: "pinsList", retryAfterMs: 120_000 }),
              ),
          }),
        ),
      ),
    ),
  );
});
