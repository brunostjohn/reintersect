import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { DiscordJoinLinkOffError, DiscordJoinNotFoundError } from "#chatImport/discord/errors";
import { pglitePrismaLayer, seedDiscordImport } from "#chatImport/discord/testing";
import { startDiscordJoin } from "./start";

const TOKEN = "join-token";

describe("startDiscordJoin", () => {
  it.effect("lets the Discord sign-in start on an open join link", () =>
    Effect.gen(function* () {
      yield* seedDiscordImport({ joinToken: TOKEN, sourceWorkspaceId: "G1" });

      expect(yield* Effect.exit(startDiscordJoin(TOKEN))).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(pglitePrismaLayer())),
  );

  it.effect("refuses to start once the admin turns the link off, or for an unknown link", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({ joinToken: TOKEN, sourceWorkspaceId: "G1" });

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { joinLinkDisabledAt: new Date() },
      });

      expect(yield* Effect.exit(startDiscordJoin(TOKEN))).toStrictEqual(
        Exit.fail(new DiscordJoinLinkOffError()),
      );
      expect(yield* Effect.exit(startDiscordJoin("unknown"))).toStrictEqual(
        Exit.fail(new DiscordJoinNotFoundError()),
      );
    }).pipe(Effect.provide(pglitePrismaLayer())),
  );
});
