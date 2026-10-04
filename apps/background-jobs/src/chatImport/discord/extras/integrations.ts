import { PrismaService } from "@reintersect/database";
import { detectIntegrations } from "@reintersect/slack-export/integrations";
import { Array, Effect } from "effect";
import { recordDetectedIntegrations } from "#chatImport/slack/integrations";

export const recordDiscordIntegrations = Effect.fn("chatImport.discord.recordIntegrations")(
  function* (importId: string) {
    const db = yield* PrismaService;

    const channels = yield* db.chatImportChannel.findMany({
      where: { importId },
      select: { botNames: true },
    });

    yield* recordDetectedIntegrations({
      importId,
      detections: detectIntegrations({
        botNames: Array.dedupe(Array.flatMap(channels, ({ botNames }) => botNames)),
        integrationLogs: [],
      }),
    });
  },
);
