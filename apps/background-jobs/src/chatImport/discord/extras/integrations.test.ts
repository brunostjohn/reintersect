import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordDiscordIntegrations } from "#chatImport/discord/extras/integrations";

const IMPORT_ID = "discord-import-integrations";

const testLayer = createAllDbsLayer({ seed: true });

describe("recordDiscordIntegrations", () => {
  it.effect("detects integrations from the bots seen posting in the server's channels", () =>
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
        },
      });
      yield* db.chatImportChannel.createMany({
        data: [
          {
            importId: IMPORT_ID,
            sourceChannelId: "100",
            name: "general",
            botNames: ["GitHub", "MEE6"],
          },
          { importId: IMPORT_ID, sourceChannelId: "200", name: "ops", botNames: ["Linear Bot"] },
          { importId: IMPORT_ID, sourceChannelId: "300", name: "quiet", botNames: [] },
        ],
      });
      yield* recordDiscordIntegrations(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported.detectedIntegrations).toEqual([
        { slug: "github", name: "GitHub", source: "bot" },
        { slug: "linear", name: "Linear", source: "bot" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records nothing when no bot posted", () =>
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
        },
      });
      yield* recordDiscordIntegrations(IMPORT_ID);

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported.detectedIntegrations).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
