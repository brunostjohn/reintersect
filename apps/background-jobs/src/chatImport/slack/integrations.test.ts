import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordDetectedIntegrations } from "#chatImport/slack/integrations";

const IMPORT_ID = "chat-import-integrations";

describe("recordDetectedIntegrations", () => {
  it.effect("merges detections by slug, keeps earlier entries and orders them by name", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
          provider: "slack",
          source: "export",
          detectedIntegrations: [{ slug: "linear", name: "Linear", source: "log" }],
        },
      });
      yield* recordDetectedIntegrations({
        importId: IMPORT_ID,
        detections: [
          { slug: "linear", name: "Linear", source: "bot" },
          { slug: "github", name: "GitHub", source: "bot" },
          { slug: "zoom", name: "Zoom", source: "bot" },
        ],
      });
      yield* recordDetectedIntegrations({ importId: IMPORT_ID, detections: [] });

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported.detectedIntegrations).toEqual([
        { slug: "github", name: "GitHub", source: "bot" },
        { slug: "linear", name: "Linear", source: "log" },
        { slug: "zoom", name: "Zoom", source: "bot" },
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
