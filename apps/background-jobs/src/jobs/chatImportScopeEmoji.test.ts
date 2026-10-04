import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Cause, Effect, Exit, Logger, Option } from "effect";
import { importedEmojiId } from "#chatImport/images/emoji";
import { ChatImportScopeEmoji } from "#jobs/chatImportScopeEmoji";

const IMPORT_ID = "slack-import-scope-emoji";

const testLayer = createAllDbsLayer({ seed: true });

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

describe("ChatImportScopeEmoji", () => {
  it.effect("scopes a Discord server's emoji by the names its reactions carry", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const emojiId = importedEmojiId(IMPORT_ID, "PartyParrot");

      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          provider: "discord",
          source: "oauth",
          private: {
            create: {
              emojiManifest: { PartyParrot: "https://cdn.discordapp.com/emojis/101.gif" },
            },
          },
        },
      });
      yield* db.customEmoji.create({
        data: {
          id: emojiId,
          organizationId: REINTERSECT_ORG_ID,
          name: "partyparrot",
          activeName: "partyparrot",
          image: `customEmoji/${emojiId}/image.gif`,
        },
      });
      yield* db.chatArchiveMessage.create({
        data: {
          id: "sam_discord_reacted",
          organizationId: REINTERSECT_ORG_ID,
          importId: IMPORT_ID,
          provider: "discord",
          teamId: BRUNO_TEAM_ID,
          sourceChannelId: "100",
          sourceChannelName: "general",
          sourceMessageId: "1100000000000000000",
          kind: "message",
          plainText: "Ship it",
          reactions: [{ name: "PartyParrot", unicode: null, count: 3, sourceUserIds: [] }],
          createdAt: new Date("2026-09-10T09:00:00.000Z"),
        },
      });
      yield* ChatImportScopeEmoji.run({ importId: IMPORT_ID }, Option.none());

      const emoji = yield* db.customEmoji.findUniqueOrThrow({
        where: { id: emojiId },
        select: { teamId: true },
      });

      expect(emoji.teamId).toBe(BRUNO_TEAM_ID);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("only logs the import after the final attempt fails", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];

      const exit = yield* Effect.exit(
        (
          ChatImportScopeEmoji.onFinalFailure?.({ importId: IMPORT_ID }, Cause.die("boom")) ??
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
