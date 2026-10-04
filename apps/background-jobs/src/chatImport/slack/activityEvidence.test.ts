import type { SlackMessageSearch, SlackSearchMatch } from "@reintersect/effect/services";
import { describe, expect, it, vi } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import {
  activityWindow,
  DAY_MS,
  exportEvidence,
  isBotMatch,
  probeEvidence,
  sweepEvidence,
  writeActivityEvidence,
} from "#chatImport/slack/activityEvidence";

const IMPORT_ID = "chat-import-evidence";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const WINDOW = activityWindow(NOW, 30);

const WINDOW_START = new Date("2026-08-25T12:00:00.000Z");

const BOTS = HashSet.make("UBOT");

const tsAt = (iso: string) => (Date.parse(iso) / 1000).toFixed(6);

interface MatchFields {
  readonly at: string;
  readonly channelId?: string;
  readonly userId?: string;
  readonly username?: string;
  readonly botId?: string;
  readonly subtype?: string;
}

const match = ({ at, channelId, userId, username, botId, subtype }: MatchFields) =>
  ({
    ts: tsAt(at),
    channelId: Option.fromNullable(channelId),
    userId: Option.fromNullable(userId),
    username: Option.fromNullable(username),
    botId: Option.fromNullable(botId),
    subtype: Option.fromNullable(subtype),
  }) satisfies SlackSearchMatch;

const search = (total: number, matches: ReadonlyArray<SlackSearchMatch>): SlackMessageSearch => ({
  total,
  newestTs: Option.map(Array.head(matches), ({ ts }) => ts),
  matches,
  nextCursor: Option.none(),
});

describe("isBotMatch", () => {
  it.each([
    ["a bot_message subtype", { subtype: "bot_message", userId: "U1" }, true],
    ["a bot id", { botId: "B1", userId: "U1" }, true],
    ["a missing author", {}, true],
    ["an author in the bot set", { userId: "UBOT" }, true],
    ["a person", { userId: "U1", username: "ada" }, false],
  ])("treats %s as %s", (_label, fields, expected) => {
    expect(isBotMatch(match({ at: "2026-09-20T00:00:00Z", ...fields }), BOTS)).toBe(expected);
  });
});

const HOUR_MS = DAY_MS / 24;

const firstInstantSearched = (after: string, utcOffsetHours: number) =>
  Date.parse(`${after}T00:00:00.000Z`) + DAY_MS - utcOffsetHours * HOUR_MS;

describe("activityWindow", () => {
  it("searches from two days before the window starts", () => {
    expect(WINDOW).toEqual({ nowMs: NOW, startMs: WINDOW_START.getTime(), after: "2026-08-23" });
  });

  it.each([
    ["the first instant of a UTC day", "2026-09-24T00:00:00.000Z", "2026-08-23"],
    ["the last instant of a UTC day", "2026-09-23T23:59:59.999Z", "2026-08-22"],
  ])("keeps the slack when the window starts at %s", (_label, now, after) => {
    expect(activityWindow(Date.parse(now), 30).after).toBe(after);
  });

  it.each([-12, 0, 14])(
    "covers the whole window when Slack reads the date at UTC offset %i",
    (utcOffsetHours) => {
      const window = activityWindow(Date.parse("2026-09-24T00:00:00.000Z"), 30);

      expect(firstInstantSearched(window.after, utcOffsetHours)).toBeLessThanOrEqual(
        window.startMs,
      );
    },
  );
});

describe("probeEvidence", () => {
  it("counts authorship over the window and names the posting apps by frequency", () => {
    const evidence = probeEvidence({
      sourceChannelId: "C1",
      search: search(57, [
        match({ at: "2026-09-23T10:00:00Z", userId: "U1" }),
        match({ at: "2026-09-23T09:00:00Z", botId: "B1", username: "Sentry" }),
        match({ at: "2026-09-23T08:00:00Z", botId: "B2", username: "GitHub" }),
        match({ at: "2026-09-23T07:00:00Z", botId: "B2", username: "GitHub" }),
        match({ at: "2026-09-23T06:00:00Z", userId: "UBOT", username: "deploy-bot" }),
        match({ at: "2026-09-23T05:00:00Z", userId: "U2" }),
        match({ at: "2026-09-23T04:00:00Z", userId: "U1" }),
      ]),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence).toEqual({
      sourceChannelId: "C1",
      recentMessageCount: 57,
      sampledMessageCount: 7,
      botMessageCount: 4,
      humanAuthorCount: 2,
      botNames: ["GitHub", "Sentry", "deploy-bot"],
      newestMessageAt: Option.some(new Date("2026-09-23T10:00:00.000Z")),
      coveredSince: WINDOW_START,
    });
  });

  it("caps the app names at five", () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const evidence = probeEvidence({
      sourceChannelId: "C1",
      search: search(
        7,
        Array.map([...names, "f"], (username) =>
          match({ at: "2026-09-20T00:00:00Z", botId: "B", username }),
        ),
      ),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence.botNames).toEqual(["f", "a", "b", "c", "d"]);
  });

  it("counts only messages inside the window once the sample reaches its start", () => {
    const evidence = probeEvidence({
      sourceChannelId: "C1",
      search: search(9, [
        match({ at: "2026-08-25T13:00:00Z", userId: "U1" }),
        match({ at: "2026-08-25T06:00:00Z", userId: "U2" }),
      ]),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence).toMatchObject({
      recentMessageCount: 1,
      sampledMessageCount: 1,
      humanAuthorCount: 1,
      newestMessageAt: Option.some(new Date("2026-08-25T13:00:00.000Z")),
    });
  });

  it("proves inactivity when the only messages predate the window", () => {
    const evidence = probeEvidence({
      sourceChannelId: "C1",
      search: search(1, [match({ at: "2026-08-25T01:00:00Z", userId: "U1" })]),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence).toMatchObject({
      recentMessageCount: 0,
      sampledMessageCount: 0,
      coveredSince: WINDOW_START,
    });
  });
});

describe("sweepEvidence", () => {
  const matches = [
    match({ at: "2026-09-20T00:00:00Z", channelId: "CSEEN", userId: "U1" }),
    match({ at: "2026-09-19T00:00:00Z", channelId: "CSEEN", botId: "B1", username: "Jira" }),
    match({ at: "2026-09-18T00:00:00Z", channelId: "CPROBED", userId: "U1" }),
    match({ at: "2026-09-17T00:00:00Z", userId: "U1" }),
  ];
  const probes = HashMap.make([
    "CPROBED",
    search(3, [match({ at: "2026-09-18T00:00:00Z", userId: "U3" })]),
  ]);

  it("covers seen and unseen channels from the watermark and lets probes override", () => {
    const watermark = Date.parse("2026-09-17T00:00:00Z");
    const evidence = sweepEvidence({
      sourceChannelIds: ["CSEEN", "CPROBED", "CUNSEEN"],
      matches,
      probes,
      watermarkMs: Option.some(watermark),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence).toEqual([
      {
        sourceChannelId: "CSEEN",
        recentMessageCount: 2,
        sampledMessageCount: 2,
        botMessageCount: 1,
        humanAuthorCount: 1,
        botNames: ["Jira"],
        newestMessageAt: Option.some(new Date("2026-09-20T00:00:00.000Z")),
        coveredSince: new Date(watermark),
      },
      expect.objectContaining({
        sourceChannelId: "CPROBED",
        recentMessageCount: 3,
        sampledMessageCount: 1,
        coveredSince: WINDOW_START,
      }),
      {
        sourceChannelId: "CUNSEEN",
        recentMessageCount: 0,
        sampledMessageCount: 0,
        botMessageCount: 0,
        humanAuthorCount: 0,
        botNames: [],
        newestMessageAt: Option.none(),
        coveredSince: new Date(watermark),
      },
    ]);
  });

  it("leaves matches from the search slack before the window out of the counts", () => {
    const evidence = sweepEvidence({
      sourceChannelIds: ["CEDGE", "CSLACK"],
      matches: [
        match({ at: "2026-08-25T12:00:00.000Z", channelId: "CEDGE", userId: "U1" }),
        match({ at: "2026-08-25T11:59:59.999Z", channelId: "CEDGE", userId: "U2" }),
        match({ at: "2026-08-24T09:00:00Z", channelId: "CSLACK", userId: "U1" }),
      ],
      probes: HashMap.empty(),
      watermarkMs: Option.some(WINDOW.startMs),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence).toMatchObject([
      { sourceChannelId: "CEDGE", recentMessageCount: 1, humanAuthorCount: 1 },
      {
        sourceChannelId: "CSLACK",
        recentMessageCount: 0,
        sampledMessageCount: 0,
        newestMessageAt: Option.some(new Date("2026-08-24T09:00:00.000Z")),
        coveredSince: WINDOW_START,
      },
    ]);
  });

  it("records only probes when the sweep never reached a watermark", () => {
    const evidence = sweepEvidence({
      sourceChannelIds: ["CSEEN", "CPROBED", "CUNSEEN"],
      matches: [],
      probes,
      watermarkMs: Option.none(),
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(Array.map(evidence, ({ sourceChannelId }) => sourceChannelId)).toEqual(["CPROBED"]);
  });
});

describe("exportEvidence", () => {
  it("samples export messages with the export's bot rules and skips channel noise", () => {
    const at = (iso: string) => tsAt(iso);
    const evidence = exportEvidence({
      sourceChannelId: "C1",
      messages: [
        { ts: at("2026-09-20T10:00:00Z"), user: "U1", text: "hello" },
        {
          ts: at("2026-09-20T09:00:00Z"),
          subtype: "bot_message",
          bot_profile: { name: "PagerDuty" },
        },
        { ts: at("2026-09-20T08:00:00Z"), user: "U9", app_id: "A1", username: "Linear" },
        { ts: at("2026-09-20T07:00:00Z"), user: "UBOT", username: "deploys" },
        { ts: at("2026-09-20T06:00:00Z"), user: "U2", subtype: "channel_join" },
        { ts: at("2026-09-20T05:00:00Z"), user: "U3" },
      ],
      botUserIds: BOTS,
      windowStartMs: WINDOW.startMs,
    });

    expect(evidence).toEqual({
      sourceChannelId: "C1",
      recentMessageCount: 5,
      sampledMessageCount: 5,
      botMessageCount: 3,
      humanAuthorCount: 2,
      botNames: ["Linear", "PagerDuty", "deploys"],
      newestMessageAt: Option.some(new Date("2026-09-20T10:00:00.000Z")),
      coveredSince: WINDOW_START,
    });
  });
});

const seedChannels = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
      channels: {
        createMany: {
          data: [
            {
              sourceChannelId: "C1",
              name: "alerts",
              newestMessageAt: new Date("2026-09-22T00:00:00.000Z"),
            },
            {
              sourceChannelId: "C2",
              name: "old",
              newestMessageAt: new Date("2026-09-01T00:00:00.000Z"),
              botNames: ["Stale"],
            },
            { sourceChannelId: "C3", name: "untouched" },
          ],
        },
      },
    },
  });
});

describe("writeActivityEvidence", () => {
  it.effect("writes every channel's evidence in one statement and keeps the newer message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedChannels;

      const executeRaw = vi.spyOn(db, "$executeRaw");
      const written = yield* writeActivityEvidence({
        importId: IMPORT_ID,
        evidence: [
          {
            sourceChannelId: "C1",
            recentMessageCount: 40,
            sampledMessageCount: 20,
            botMessageCount: 19,
            humanAuthorCount: 1,
            botNames: ["GitHub", 'Sentry, "Inc"'],
            newestMessageAt: Option.some(new Date("2026-09-20T00:00:00.000Z")),
            coveredSince: WINDOW_START,
          },
          {
            sourceChannelId: "C2",
            recentMessageCount: 0,
            sampledMessageCount: 0,
            botMessageCount: 0,
            humanAuthorCount: 0,
            botNames: [],
            newestMessageAt: Option.some(new Date("2026-09-10T00:00:00.000Z")),
            coveredSince: new Date("2026-09-15T00:00:00.000Z"),
          },
        ],
      });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
      });

      expect(written).toBe(2);
      expect(executeRaw).toHaveBeenCalledOnce();
      expect(channels[0]).toMatchObject({
        recentMessageCount: 40,
        sampledMessageCount: 20,
        botMessageCount: 19,
        humanAuthorCount: 1,
        botNames: ["GitHub", 'Sentry, "Inc"'],
        newestMessageAt: new Date("2026-09-22T00:00:00.000Z"),
        activityCoveredSince: WINDOW_START,
      });
      expect(channels[1]).toMatchObject({
        recentMessageCount: 0,
        sampledMessageCount: 0,
        botNames: [],
        newestMessageAt: new Date("2026-09-10T00:00:00.000Z"),
        activityCoveredSince: new Date("2026-09-15T00:00:00.000Z"),
      });
      expect(channels[2]).toMatchObject({
        recentMessageCount: null,
        sampledMessageCount: null,
        activityCoveredSince: null,
      });

      executeRaw.mockRestore();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("writes nothing without evidence", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedChannels;

      const executeRaw = vi.spyOn(db, "$executeRaw");

      expect(yield* writeActivityEvidence({ importId: IMPORT_ID, evidence: [] })).toBe(0);
      expect(executeRaw).not.toHaveBeenCalled();

      executeRaw.mockRestore();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
