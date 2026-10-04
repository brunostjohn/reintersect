import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SlackApiError, SlackPlatformCause } from "@reintersect/effect/errors";
import { Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Logger, Option, Ref, Stream } from "effect";
import {
  DISCORD_CDN,
  fakeDiscordImages,
  RequestedUrls,
  TransformsTestLayer,
} from "#chatImport/discord/extras/testFixtures";
import { ChatImportAvatars } from "#jobs/chatImportAvatars";

const IMPORT_ID = "slack-import-avatars";

const AVATAR_HOST = "https://avatars.slack-edge.com";

const PNG = { contentType: "image/png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };

interface PersonFields {
  readonly actorId?: string;
  readonly isBot?: boolean;
  readonly isDeleted?: boolean;
  readonly avatarKey?: string;
  readonly avatarUrl?: string | null;
}

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const slackLayer = Layer.succeed(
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
    searchMessages: unexpected,
    listPins: unexpected,
    postMessage: unexpected,
    downloadPrivateFile: unexpected,
    downloadImage: ({ url }) =>
      url.endsWith("gone.png")
        ? Effect.fail(
            new SlackApiError({
              operation: "imageDownload",
              cause: new SlackPlatformCause({ code: "file_not_found" }),
            }),
          )
        : Effect.succeed(PNG),
  }),
);

const DISCORD_AVATAR_URL = `${DISCORD_CDN}/avatars/1/ada.png`;

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  S3TestLayer,
  BunFileSystem.layer,
  TransformsTestLayer,
  fakeDiscordImages({ [DISCORD_AVATAR_URL]: {} }),
  slackLayer,
);

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
    },
  });
  yield* db.actor.create({
    data: {
      id: "actor-ada",
      kind: "imported",
      displayName: "Ada",
      avatarUrl: `${AVATAR_HOST}/ada.png`,
    },
  });

  const person = (sourceUserId: string, fields: PersonFields = {}) => ({
    id: `person-${sourceUserId}`,
    importId: IMPORT_ID,
    sourceUserId,
    displayName: sourceUserId,
    avatarUrl: `${AVATAR_HOST}/${sourceUserId}.png`,
    ...fields,
  });

  yield* db.chatImportPerson.createMany({
    data: [
      person("ada", { actorId: "actor-ada" }),
      person("grace"),
      person("bot", { isBot: true }),
      person("left", { isDeleted: true }),
      person("done", {
        avatarKey: "chatImports/done.png",
        avatarUrl: "https://cdn.test/done.png",
      }),
      person("gone"),
      person("faceless", { avatarUrl: null }),
    ],
  });
});

const run = ChatImportAvatars.run({ importId: IMPORT_ID }, Option.none());

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

describe("ChatImportAvatars", () => {
  it.effect("re-hosts profile pictures once and updates imported authors", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      yield* seed;
      yield* run;

      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        select: { sourceUserId: true, avatarKey: true, avatarUrl: true },
        orderBy: { sourceUserId: "asc" },
      });
      const byId = new Map(Array.map(people, (person) => [person.sourceUserId, person] as const));
      const actor = yield* db.actor.findUniqueOrThrow({ where: { id: "actor-ada" } });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const uploaded = yield* s3.getUploadedFiles;

      expect(imported.avatarsImported).toBe(2);
      expect(uploaded).toHaveLength(2);
      expect(byId.get("ada")?.avatarKey).toMatch(
        new RegExp(`^chatImports/${IMPORT_ID}/avatars/person-ada/.+\\.png$`),
      );
      expect(byId.get("ada")?.avatarUrl).toBe(
        `https://apollo.cdn.reintersect.com/${byId.get("ada")?.avatarKey}`,
      );
      expect(actor.avatarUrl).toBe(byId.get("ada")?.avatarUrl);
      expect(byId.get("grace")?.avatarKey).not.toBeNull();
      expect(byId.get("bot")).toMatchObject({
        avatarKey: null,
        avatarUrl: `${AVATAR_HOST}/bot.png`,
      });
      expect(byId.get("left")?.avatarKey).toBeNull();
      expect(byId.get("done")?.avatarUrl).toBe("https://cdn.test/done.png");
      expect(byId.get("gone")).toMatchObject({
        avatarKey: null,
        avatarUrl: `${AVATAR_HOST}/gone.png`,
      });
      expect(byId.get("faceless")?.avatarKey).toBeNull();

      yield* run;

      expect(yield* s3.getUploadedFiles).toHaveLength(2);
      expect(
        (yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } })).avatarsImported,
      ).toBe(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-hosts Discord avatars for a Discord import", () =>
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
        },
      });
      yield* db.chatImportPerson.create({
        data: {
          id: "person-discord-ada",
          importId: IMPORT_ID,
          sourceUserId: "1",
          displayName: "ada",
          avatarUrl: DISCORD_AVATAR_URL,
        },
      });
      yield* run;

      const person = yield* db.chatImportPerson.findUniqueOrThrow({
        where: { id: "person-discord-ada" },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(person.avatarKey).toMatch(
        new RegExp(`^chatImports/${IMPORT_ID}/avatars/person-discord-ada/.+\\.png$`),
      );
      expect(imported.avatarsImported).toBe(1);
      expect(yield* Ref.get(requested)).toEqual([DISCORD_AVATAR_URL]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing for a cancelled import", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      yield* seed;
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { status: "cancelled" } });
      yield* run;

      expect(yield* s3.getUploadedFiles).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("only logs the import after the final attempt fails", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];

      const exit = yield* Effect.exit(
        (
          ChatImportAvatars.onFinalFailure?.({ importId: IMPORT_ID }, Cause.die("boom")) ??
          Effect.void
        ).pipe(Effect.provide(captureLogs(logs))),
      );

      expect(exit).toStrictEqual(Exit.void);
      expect(logs).toEqual([
        { level: "WARN", message: [expect.any(String), { importId: IMPORT_ID }] },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
