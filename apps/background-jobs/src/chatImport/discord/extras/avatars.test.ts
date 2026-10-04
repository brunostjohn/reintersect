import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order, Ref } from "effect";
import { importDiscordAvatars } from "#chatImport/discord/extras/avatars";
import {
  archiveObjectStore,
  CONFIGURED_CDN,
  DISCORD_CDN,
  fakeDiscordImages,
  RequestedUrls,
  ScheduledTransforms,
  TransformsTestLayer,
} from "#chatImport/discord/extras/testFixtures";
import { archiveMediaRef } from "#chatImport/discord/files/archiveMedia";

const IMPORT_ID = "discord-import-avatars";

const ICON_URL = `${CONFIGURED_CDN}/icons/guild-1/server.png`;

const PART_ID = "discord-avatars-part";

const PART_KEY = "parts/discord-avatars.zip";

const person = (sourceUserId: string, avatarUrl: string) => ({
  id: `person-${sourceUserId}`,
  importId: IMPORT_ID,
  sourceUserId,
  displayName: sourceUserId,
  avatarUrl,
});

const exportRef = (entryPath: string) => archiveMediaRef({ partId: PART_ID, entryPath });

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  S3TestLayer,
  BunFileSystem.layer,
  TransformsTestLayer,
  fakeDiscordImages({
    [ICON_URL]: {},
    [`${DISCORD_CDN}/avatars/1/ada.png`]: {},
    [`${CONFIGURED_CDN}/avatars/2/grace.png`]: {},
    "https://images.example.test/mallory.png": {},
  }),
);

const seed = Effect.gen(function* () {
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
      sourceWorkspaceIconUrl: ICON_URL,
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      person("ada", `${DISCORD_CDN}/avatars/1/ada.png`),
      person("grace", `${CONFIGURED_CDN}/avatars/2/grace.png`),
      person("mallory", "https://images.example.test/mallory.png"),
      person("boxed", "archive:missing-part/avatars/boxed.png"),
      person("gone", `${DISCORD_CDN}/avatars/5/gone.png`),
    ],
  });
});

const clearWorkspaceLogo = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.update({ where: { id: REINTERSECT_ORG_ID }, data: { logo: null } });
});

describe("importDiscordAvatars", () => {
  it.effect(
    "re-hosts Discord CDN avatars only and applies the server icon to a bare workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const requested = yield* RequestedUrls;
        const transforms = yield* ScheduledTransforms;

        yield* clearWorkspaceLogo;
        yield* seed;

        const uploaded = yield* importDiscordAvatars(IMPORT_ID);
        const people = yield* db.chatImportPerson.findMany({
          where: { importId: IMPORT_ID },
          select: { sourceUserId: true, avatarKey: true },
          orderBy: { sourceUserId: "asc" },
        });
        const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
        const organization = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { logo: true },
        });

        expect(uploaded).toBe(2);
        expect(imported.avatarsImported).toBe(2);
        expect(
          Array.map(people, ({ sourceUserId, avatarKey }) => [sourceUserId, avatarKey !== null]),
        ).toEqual([
          ["ada", true],
          ["boxed", false],
          ["gone", false],
          ["grace", true],
          ["mallory", false],
        ]);
        expect(Array.sort(yield* Ref.get(requested), Order.string)).toEqual([
          `${CONFIGURED_CDN}/avatars/2/grace.png`,
          ICON_URL,
          `${DISCORD_CDN}/avatars/1/ada.png`,
          `${DISCORD_CDN}/avatars/5/gone.png`,
        ]);
        expect(organization.logo).toMatch(
          new RegExp(`^orgProfiles/${REINTERSECT_ORG_ID}/.+\\.png$`),
        );
        expect(imported.logoAppliedAt).toBeInstanceOf(Date);
        expect(yield* Ref.get(transforms)).toEqual([{ _tag: "org", id: REINTERSECT_ORG_ID }]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a workspace logo that is already set", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const requested = yield* RequestedUrls;

      yield* seed;
      yield* importDiscordAvatars(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { logo: true },
      });

      expect(organization.logo).toBe("reintersect-logo.png");
      expect(imported.logoAppliedAt).toBeNull();
      expect(yield* Ref.get(requested)).not.toContain(ICON_URL);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads an archive import's server icon and avatars from the uploaded export", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;
      const requested = yield* RequestedUrls;

      yield* clearWorkspaceLogo;
      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          provider: "discord",
          source: "export",
          sourceWorkspaceIconUrl: exportRef("export/Acme-Icon.png"),
          exportParts: {
            create: { id: PART_ID, objectKey: PART_KEY, fileName: "discord.zip", sizeBytes: 1 },
          },
        },
      });
      yield* db.chatImportPerson.createMany({
        data: [
          person("ada", `${DISCORD_CDN}/avatars/1/ada.png`),
          person("grace", exportRef("export/avatars/grace.png")),
          person("lost", exportRef("export/avatars/lost.png")),
        ],
      });

      const uploaded = yield* importDiscordAvatars(IMPORT_ID);
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        select: { sourceUserId: true, avatarKey: true },
        orderBy: { sourceUserId: "asc" },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { logo: true },
      });

      expect(uploaded).toBe(2);
      expect(
        Array.map(people, ({ sourceUserId, avatarKey }) => [sourceUserId, avatarKey !== null]),
      ).toEqual([
        ["ada", true],
        ["grace", true],
        ["lost", false],
      ]);
      expect(organization.logo).toMatch(new RegExp(`^orgProfiles/${REINTERSECT_ORG_ID}/.+\\.png$`));
      expect(imported.logoAppliedAt).toBeInstanceOf(Date);
      expect(yield* s3.getUploadedFiles).toHaveLength(3);
      expect(yield* Ref.get(requested)).toEqual([`${DISCORD_CDN}/avatars/1/ada.png`]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          BunFileSystem.layer,
          TransformsTestLayer,
          fakeDiscordImages({ [`${DISCORD_CDN}/avatars/1/ada.png`]: {} }),
          archiveObjectStore({
            objectKey: PART_KEY,
            entries: [
              { name: "export/Acme-Icon.png", content: "icon-bytes" },
              { name: "export/avatars/grace.png", content: "grace-bytes" },
            ],
          }),
        ),
      ),
    ),
  );
});
