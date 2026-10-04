import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { DiscordJoinLinkOffError, DiscordJoinNotFoundError } from "#chatImport/discord/errors";
import {
  memoryRedisLayer,
  pglitePrismaLayer,
  seedDiscordImport,
} from "#chatImport/discord/testing";
import { discordJoinIntentAllows, startDiscordJoin } from "./intent";

const TOKEN = "join-token";

const testLayer = () => Layer.mergeAll(pglitePrismaLayer(), memoryRedisLayer());

const seedListedPerson = Effect.gen(function* () {
  const db = yield* PrismaService;

  const chatImport = yield* seedDiscordImport({ joinToken: TOKEN, sourceWorkspaceId: "G1" });

  yield* db.chatImportPerson.create({
    data: {
      importId: chatImport.id,
      sourceUserId: "D1",
      displayName: "Ada",
      inviteDecision: "invite",
    },
  });
  yield* db.chatImportPerson.create({
    data: { importId: chatImport.id, sourceUserId: "D2", displayName: "Bo" },
  });

  return chatImport;
});

describe("startDiscordJoin", () => {
  it.effect("lets only people on the list sign up with the intent it hands out", () =>
    Effect.gen(function* () {
      yield* seedListedPerson;

      const { intent } = yield* startDiscordJoin(TOKEN);
      const allows = (discordUserId: unknown) =>
        startDiscordJoin(TOKEN).pipe(
          Effect.flatMap((started) =>
            discordJoinIntentAllows({ intent: started.intent, discordUserId }),
          ),
        );

      expect(intent).toMatch(/^[\w-]{43}$/);
      expect(yield* discordJoinIntentAllows({ intent, discordUserId: "D1" })).toBe(true);
      expect(yield* allows("D2")).toBe(false);
      expect(yield* allows("D9")).toBe(false);
      expect(yield* allows(undefined)).toBe(false);
      expect(yield* discordJoinIntentAllows({ intent: "forged", discordUserId: "D1" })).toBe(false);
      expect(yield* discordJoinIntentAllows({ intent: undefined, discordUserId: "D1" })).toBe(
        false,
      );
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("honours each intent for one sign-up check only", () =>
    Effect.gen(function* () {
      yield* seedListedPerson;

      const { intent } = yield* startDiscordJoin(TOKEN);
      const spent = yield* startDiscordJoin(TOKEN);

      expect(yield* discordJoinIntentAllows({ intent, discordUserId: "D1" })).toBe(true);
      expect(yield* discordJoinIntentAllows({ intent, discordUserId: "D1" })).toBe(false);
      expect(
        yield* discordJoinIntentAllows({ intent: spent.intent, discordUserId: undefined }),
      ).toBe(false);
      expect(yield* discordJoinIntentAllows({ intent: spent.intent, discordUserId: "D1" })).toBe(
        false,
      );
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("stops honouring intents once the admin turns the link off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedListedPerson;
      const { intent } = yield* startDiscordJoin(TOKEN);

      yield* db.chatImport.update({
        where: { id: chatImport.id },
        data: { joinLinkDisabledAt: new Date() },
      });

      expect(yield* discordJoinIntentAllows({ intent, discordUserId: "D1" })).toBe(false);
      expect(yield* Effect.exit(startDiscordJoin(TOKEN))).toStrictEqual(
        Exit.fail(new DiscordJoinLinkOffError()),
      );
      expect(yield* Effect.exit(startDiscordJoin("unknown"))).toStrictEqual(
        Exit.fail(new DiscordJoinNotFoundError()),
      );
    }).pipe(Effect.provide(testLayer())),
  );
});
