import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { summarizeActivity, writeActivityEvidence } from "#chatImport/activityEvidence";

const IMPORT_ID = "chat-import-neutral-evidence";

const WINDOW_START = new Date("2026-08-25T12:00:00.000Z");

const sample = (iso: string, authorId: string, botName: Option.Option<string>) => ({
  sourceChannelId: "C1",
  atMs: Date.parse(iso),
  isBot: Option.isSome(botName),
  authorId: Option.some(authorId),
  botName,
});

describe("summarizeActivity", () => {
  it("counts the window and names bots by how often they posted", () => {
    expect(
      summarizeActivity(
        [
          sample("2026-09-20T00:00:00.000Z", "U1", Option.none()),
          sample("2026-09-19T00:00:00.000Z", "U2", Option.none()),
          sample("2026-09-18T00:00:00.000Z", "B1", Option.some("Sentry")),
          sample("2026-09-17T00:00:00.000Z", "B2", Option.some("GitHub")),
          sample("2026-09-16T00:00:00.000Z", "B2", Option.some("GitHub")),
          sample("2026-08-01T00:00:00.000Z", "U3", Option.none()),
        ],
        WINDOW_START.getTime(),
      ),
    ).toEqual({
      sampledMessageCount: 5,
      botMessageCount: 3,
      humanAuthorCount: 2,
      botNames: ["GitHub", "Sentry"],
      newestMessageAt: Option.some(new Date("2026-09-20T00:00:00.000Z")),
    });
  });
});

describe("writeActivityEvidence", () => {
  it.effect("writes unknown authorship and forum post counts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.chatImport.create({
        data: {
          id: IMPORT_ID,
          organizationId: REINTERSECT_ORG_ID,
          provider: "discord",
          source: "oauth",
          channels: {
            createMany: {
              data: [
                { sourceChannelId: "F1", name: "ideas", kind: "forum", postCount: 9 },
                { sourceChannelId: "T1", name: "chat", postCount: 3 },
              ],
            },
          },
        },
      });

      const written = yield* writeActivityEvidence({
        importId: IMPORT_ID,
        evidence: [
          {
            sourceChannelId: "F1",
            recentMessageCount: 12,
            sampledMessageCount: null,
            botMessageCount: null,
            humanAuthorCount: null,
            botNames: [],
            newestMessageAt: Option.some(new Date("2026-09-12T00:00:00.000Z")),
            coveredSince: WINDOW_START,
            postCount: 4,
          },
          {
            sourceChannelId: "T1",
            recentMessageCount: 2,
            sampledMessageCount: 2,
            botMessageCount: 0,
            humanAuthorCount: 1,
            botNames: [],
            newestMessageAt: Option.none(),
            coveredSince: WINDOW_START,
          },
        ],
      });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
        select: {
          sourceChannelId: true,
          recentMessageCount: true,
          sampledMessageCount: true,
          botMessageCount: true,
          humanAuthorCount: true,
          newestMessageAt: true,
          activityCoveredSince: true,
          postCount: true,
        },
      });

      expect(written).toBe(2);
      expect(channels).toEqual([
        {
          sourceChannelId: "F1",
          recentMessageCount: 12,
          sampledMessageCount: null,
          botMessageCount: null,
          humanAuthorCount: null,
          newestMessageAt: new Date("2026-09-12T00:00:00.000Z"),
          activityCoveredSince: WINDOW_START,
          postCount: 4,
        },
        {
          sourceChannelId: "T1",
          recentMessageCount: 2,
          sampledMessageCount: 2,
          botMessageCount: 0,
          humanAuthorCount: 1,
          newestMessageAt: null,
          activityCoveredSince: WINDOW_START,
          postCount: 3,
        },
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
